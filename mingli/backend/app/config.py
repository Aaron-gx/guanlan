"""全局配置。

原则：所有可变项来自环境变量，代码里只有安全默认值。
SECRET_KEY 没有默认值时，首次启动自动生成并写回 .env，保证「开箱即用」的同时不在代码库里留明文。
初始管理员密码开发期固定为 admin，上线前通过 MINGLI_ADMIN_PASSWORD 环境变量覆盖或登录后修改。
"""
from __future__ import annotations

import os
import secrets
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = BACKEND_DIR.parent
DATA_DIR = Path(os.environ.get("MINGLI_DATA_DIR", PROJECT_DIR / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)

DB_PATH = DATA_DIR / "mingli.db"
DATABASE_URL = f"sqlite:///{DB_PATH}"


def _ensure_env_secret(key: str) -> str:
    """从环境变量读密钥；读不到则生成并持久化到 data/.env，重启不漂移。"""
    val = os.environ.get(key)
    if val:
        return val
    env_file = DATA_DIR / ".env"
    lines = []
    if env_file.exists():
        lines = env_file.read_text(encoding="utf-8").splitlines()
    stored = {l.split("=", 1)[0]: l.split("=", 1)[1] for l in lines if "=" in l}
    if key in stored:
        return stored[key]
    val = secrets.token_urlsafe(32)
    stored[key] = val
    env_file.write_text(
        "\n".join(f"{k}={v}" for k, v in stored.items()) + "\n", encoding="utf-8"
    )
    try:
        os.environ[key] = val
    except OSError:
        pass
    return val


SECRET_KEY = _ensure_env_secret("MINGLI_SECRET_KEY")
# 初始密码开发期固定 admin；上线时用 MINGLI_ADMIN_PASSWORD 环境变量注入强密码
INIT_ADMIN_PASSWORD = os.environ.get("MINGLI_ADMIN_PASSWORD", "admin")
INIT_ADMIN_USER = os.environ.get("MINGLI_ADMIN_USER", "master")

SESSION_TTL_SECONDS = int(os.environ.get("MINGLI_SESSION_TTL", 60 * 60 * 24 * 7))

# 时间标准化口径版本：任何口径变更必须 bump 并在服务内注明变更内容
CALENDAR_POLICY_VERSION = "v1"
CHART_SCHEMA_VERSION = "v1"

CORS_ORIGINS = [
    o.strip()
    for o in os.environ.get(
        "MINGLI_CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if o.strip()
]

CITIES_FILE = BACKEND_DIR / "cities.json"
