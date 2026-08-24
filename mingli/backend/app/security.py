"""最小登录保护。

- 密码：bcrypt 哈希，绝不落明文；
- 会话：HMAC 签名的时间戳令牌，HttpOnly Cookie 携带，服务端无状态；
- CSRF：所有写接口校验 Origin 同源；
- 限流：登录接口每 IP 15 分钟 10 次（内存计数，单实例口径足够）。
"""
from __future__ import annotations

import hashlib
import hmac
import os
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, Response, status
import bcrypt
from sqlmodel import Session, select

from . import config
from .models import User

SESSION_COOKIE = "mingli_session"


def hash_password(plain: str) -> str:
    # bcrypt 输入上限 72 字节，超长截断（本系统密码不会这么长，防御性处理）
    return bcrypt.hashpw(plain.encode()[:72], bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode()[:72], hashed.encode())
    except Exception:
        return False


def ensure_admin(session: Session | None = None) -> None:
    """首次启动时用 config 里的初始密码建管理员。"""
    from .db import engine

    with Session(engine) as s:
        existing = s.exec(select(User).where(User.username == config.INIT_ADMIN_USER)).first()
        if existing is None:
            s.add(
                User(
                    username=config.INIT_ADMIN_USER,
                    password_hash=hash_password(config.INIT_ADMIN_PASSWORD),
                    role="admin",
                )
            )
            s.commit()


# ── 会话令牌 ────────────────────────────────────────────────

def _sign(payload: str) -> str:
    return hmac.new(config.SECRET_KEY.encode(), payload.encode(), hashlib.sha256).hexdigest()


def create_session_token(username: str) -> str:
    expires = int(time.time()) + config.SESSION_TTL_SECONDS
    payload = f"{username}.{expires}"
    return f"{payload}.{_sign(payload)}"


def verify_session_token(token: str) -> str | None:
    """校验令牌，返回用户名；失败返回 None。"""
    try:
        username, expires, sig = token.rsplit(".", 2)
        payload = f"{username}.{expires}"
        if not hmac.compare_digest(sig, _sign(payload)):
            return None
        if int(expires) < time.time():
            return None
        return username
    except (ValueError, AttributeError):
        return None


def set_session_cookie(response: Response, username: str) -> None:
    response.set_cookie(
        SESSION_COOKIE,
        create_session_token(username),
        httponly=True,
        samesite="lax",
        # HTTPS 部署经 MINGLI_COOKIE_SECURE=1 切换，Cookie 仅经加密信道传输
        secure=os.environ.get("MINGLI_COOKIE_SECURE", "").lower() in ("1", "true"),
        max_age=config.SESSION_TTL_SECONDS,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/")


async def require_user(request: Request) -> str:
    """业务接口统一鉴权依赖（令牌签名 + 用户仍然存在）。"""
    token = request.cookies.get(SESSION_COOKIE)
    username = verify_session_token(token) if token else None
    if username is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "未登录或会话已过期")
    from .db import engine

    with Session(engine) as s:
        if s.exec(select(User).where(User.username == username)).first() is None:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "用户不存在或已被删除")
    return username


async def require_admin(request: Request) -> User:
    """管理接口依赖：会话有效且角色为 admin。返回完整 User 行。"""
    username = await require_user(request)
    from .db import engine

    with Session(engine) as s:
        user = s.exec(select(User).where(User.username == username)).first()
    if user is None or user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "需要管理员权限")
    return user


async def require_same_origin(request: Request) -> None:
    """写接口的 CSRF 防线：Origin 必须同源或在白名单。
    反代部署时真实来源看 X-Forwarded-Host（前提：后端不对公网发布）。"""
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return
    origin = request.headers.get("origin")
    if not origin:  # 同源 fetch 某些场景不带 Origin，但有 Referer 兜底
        referer = request.headers.get("referer", "")
        origin = referer.rsplit("/", 3)[0] if referer.startswith("http") else None
    host = request.headers.get("x-forwarded-host") or request.headers.get("host", "")
    allowed = {f"http://{host}", f"https://{host}", *config.CORS_ORIGINS}
    if origin and origin not in allowed:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "跨站请求被拒绝")


# ── 登录限流（内存，单实例） ─────────────────────────────────

_login_attempts: dict[str, deque[float]] = defaultdict(deque)
RATE_WINDOW = 15 * 60
RATE_MAX = 10


def check_login_rate(client_ip: str) -> None:
    now = time.time()
    q = _login_attempts[client_ip]
    while q and now - q[0] > RATE_WINDOW:
        q.popleft()
    if len(q) >= RATE_MAX:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "尝试过于频繁，请稍后再试")
    q.append(now)
