"""登录/登出/会话 + 用户管理（admin）。"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel
from sqlmodel import Session, select

from ..db import get_session
from ..models import User
from ..security import (
    check_login_rate,
    clear_session_cookie,
    hash_password,
    require_admin,
    require_user,
    set_session_cookie,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginBody(BaseModel):
    username: str
    password: str


def _get_user_row(session: Session, username: str) -> User | None:
    return session.exec(select(User).where(User.username == username)).first()


def _admin_count(session: Session) -> int:
    return len(session.exec(select(User).where(User.role == "admin")).all())


@router.post("/login")
def login(
    body: LoginBody,
    request: Request,
    response: Response,
    session: Session = Depends(get_session),
):
    check_login_rate(request.client.host if request.client else "unknown")
    user = _get_user_row(session, body.username)
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "用户名或密码错误")
    set_session_cookie(response, user.username)
    return {"ok": True, "username": user.username, "role": user.role}


@router.post("/logout")
def logout(response: Response):
    clear_session_cookie(response)
    return {"ok": True}


@router.get("/me")
async def me(username: str = Depends(require_user)):
    from ..db import engine

    with Session(engine) as s:
        user = _get_user_row(s, username)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "用户不存在或已被删除")
    return {"username": user.username, "role": user.role}


@router.get("/usernames")
def list_usernames(username: str = Depends(require_user), session: Session = Depends(get_session)):
    """全部用户名（仅用户名，供亲属共享选择；账号管理仍走 /users）。"""
    users = session.exec(select(User.username).order_by(User.id)).all()  # type: ignore[union-attr]
    return {"usernames": [u for u in users if u != username]}


# ── 用户管理（仅 admin） ─────────────────────────────────


class UserCreate(BaseModel):
    username: str
    password: str
    role: str = "user"


class UserUpdate(BaseModel):
    username: str | None = None
    password: str | None = None
    role: str | None = None


def _validate_username(name: str) -> str:
    name = name.strip()
    if not (2 <= len(name) <= 24):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "用户名需 2–24 个字符")
    return name


def _validate_password(pw: str) -> str:
    if not (6 <= len(pw) <= 64):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "密码需 6–64 个字符")
    return pw


def _validate_role(role: str) -> str:
    if role not in ("admin", "user"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "角色只能是 admin 或 user")
    return role


@router.get("/users")
def list_users(admin: User = Depends(require_admin), session: Session = Depends(get_session)):
    users = session.exec(select(User).order_by(User.id)).all()
    return [
        {
            "id": u.id,
            "username": u.username,
            "role": u.role,
            "created_at": u.created_at.isoformat() if u.created_at else None,
        }
        for u in users
    ]


@router.post("/users", status_code=201)
def create_user(
    body: UserCreate,
    admin: User = Depends(require_admin),
    session: Session = Depends(get_session),
):
    name = _validate_username(body.username)
    pw = _validate_password(body.password)
    role = _validate_role(body.role)
    if _get_user_row(session, name) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "用户名已存在")
    session.add(User(username=name, password_hash=hash_password(pw), role=role))
    session.commit()
    return {"ok": True}


@router.patch("/users/{user_id}")
def update_user(
    user_id: int,
    body: UserUpdate,
    admin: User = Depends(require_admin),
    session: Session = Depends(get_session),
):
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "用户不存在")
    if body.username is not None:
        name = _validate_username(body.username)
        if name != user.username and _get_user_row(session, name) is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, "用户名已存在")
        user.username = name
    if body.role is not None:
        role = _validate_role(body.role)
        if user.role == "admin" and role != "admin" and _admin_count(session) <= 1:
            raise HTTPException(status.HTTP_409_CONFLICT, "系统至少保留一名管理员")
        user.role = role
    if body.password is not None:
        user.password_hash = hash_password(_validate_password(body.password))
    session.add(user)
    session.commit()
    return {"ok": True}


@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    admin: User = Depends(require_admin),
    session: Session = Depends(get_session),
):
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "用户不存在")
    if user.id == admin.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "不能删除当前登录的账号")
    if user.role == "admin" and _admin_count(session) <= 1:
        raise HTTPException(status.HTTP_409_CONFLICT, "系统至少保留一名管理员")
    session.delete(user)
    session.commit()
    return {"ok": True}
