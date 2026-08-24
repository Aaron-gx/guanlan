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
    _migrate_user_role()
    _migrate_prediction()
    ensure_admin()
    _seed_cases()


def _migrate_user_role() -> None:
    """user.role 列的轻量迁移（SQLite ADD COLUMN，幂等）。

    create_all 只建新表不加列；存量库在此补列，并把既有
    master 提升为 admin（若还没有任何管理员）。
    """
    from sqlalchemy import text

    with Session(engine) as session:
        cols = [r[1] for r in session.execute(text('PRAGMA table_info("user")'))]
        if "role" not in cols:
            session.execute(text('ALTER TABLE "user" ADD COLUMN role VARCHAR DEFAULT \'user\''))
            session.commit()
        admins = session.execute(text('SELECT COUNT(*) FROM "user" WHERE role = \'admin\'')).scalar()
        if not admins:
            session.execute(text('UPDATE "user" SET role = \'admin\' WHERE username = \'master\''))
            session.commit()


def _migrate_prediction() -> None:
    """prediction 表升级：chart_id 放宽可空 + 新增 person_id/source（表重建，幂等）。

    占卜卦象没有命盘（chart），预注册验证本需要容纳无盘预测。
    SQLite 无法 ALTER 放宽 NOT NULL，走建新表→搬数据→改名。
    """
    from sqlalchemy import text

    with Session(engine) as session:
        cols = [r[1] for r in session.execute(text('PRAGMA table_info("prediction")'))]
        if not cols or "source" in cols:
            return
        session.execute(
            text(
                """
                CREATE TABLE prediction_new (
                    id INTEGER PRIMARY KEY,
                    chart_id INTEGER REFERENCES chart (id),
                    reading_id INTEGER REFERENCES reading (id),
                    person_id INTEGER REFERENCES person (id),
                    source VARCHAR DEFAULT '' NOT NULL,
                    content JSON NOT NULL,
                    content_hash VARCHAR NOT NULL,
                    status VARCHAR NOT NULL,
                    locked_at DATETIME NOT NULL
                )
                """
            )
        )
        session.execute(
            text(
                """
                INSERT INTO prediction_new (id, chart_id, reading_id, content, content_hash, status, locked_at)
                SELECT id, chart_id, reading_id, content, content_hash, status, locked_at FROM prediction
                """
            )
        )
        session.execute(text("DROP TABLE prediction"))
        session.execute(text("ALTER TABLE prediction_new RENAME TO prediction"))
        session.execute(text("CREATE INDEX ix_prediction_chart_id ON prediction (chart_id)"))
        session.commit()


def _seed_cases() -> None:
    """名人案例库种子（幂等；表为空或增量时灌入）。"""
    from .services.cases_seed import seed_celebrities

    with Session(engine) as session:
        try:
            seed_celebrities(session)
        except Exception:  # noqa: BLE001 — 种子失败不阻断启动
            session.rollback()


def get_session() -> Iterator[Session]:
    with Session(engine) as session:
        yield session
