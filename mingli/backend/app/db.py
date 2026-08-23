"""数据库会话与初始化。"""
from __future__ import annotations

from collections.abc import Iterator

from sqlmodel import Session, SQLModel, create_engine

from . import config

# check_same_thread=False：FastAPI 多线程访问 SQLite 的必要参数；
# 写入只发生在单个 uvicorn worker（P0 单实例约束），无并发写风险。
engine = create_engine(
    config.DATABASE_URL,
    connect_args={"check_same_thread": False},
    echo=False,
)


def init_db() -> None:
    """建表 + 初始化管理员。

    正式路径是 Alembic 迁移（alembic upgrade head）；
    本函数作为开发兜底，保证直接 uvicorn 起服务也能用。
    """
    # 延迟导入，避免模型未注册就 create_all
    from . import models  # noqa: F401
    from .security import ensure_admin

    SQLModel.metadata.create_all(engine)
    ensure_admin()


def get_session() -> Iterator[Session]:
    with Session(engine) as session:
        yield session
