"""SQLModel 表定义。

设计要点（对应《P0 技术设计草案》第六章）：
- normalized_time / chart / reading / prediction 创建后只读，修正即新建版本；
- birth_input 只存原始输入，不覆盖；
- 软删除：person.deleted_at 非空即视为删除。
"""
from __future__ import annotations

from datetime import UTC, datetime

from sqlmodel import JSON, Column, Field, SQLModel


def utcnow() -> datetime:
    return datetime.now(UTC)


class User(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    username: str = Field(index=True, unique=True)
    password_hash: str
    role: str = Field(default="user")  # admin / user
    created_at: datetime = Field(default_factory=utcnow)


class Person(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str = Field(index=True)
    gender: str  # male / female
    relation: str = ""  # 与我的关系：本人/父亲/母亲/朋友…（自由文本）
    note: str = ""
    # 档案出生信息快照（最近一次排盘的原始输入），供表单回填、避免重复填写；
    # 历史输入不变更，仍在 BirthInput 中逐条留痕。
    birth_profile: dict | None = Field(default=None, sa_column=Column(JSON))
    # 多用户隔离：档案归属（创建者用户名）；他人须经 PersonShare 授权（亲属共享）才能访问
    owner_username: str = Field(default="", index=True)
    created_at: datetime = Field(default_factory=utcnow)
    deleted_at: datetime | None = None  # 软删除


class PersonShare(SQLModel, table=True):
    """亲属共享授权（自选档案）：把指定档案共享给指定用户（可访问/排盘；删除与再授权仍限主人）。"""

    id: int | None = Field(default=None, primary_key=True)
    person_id: int = Field(foreign_key="person.id", index=True)
    username: str = Field(index=True)
    created_at: datetime = Field(default_factory=utcnow)


class ShareAll(SQLModel, table=True):
    """亲属共享授权（全部档案）：主人名下当前与未来的全部档案对指定用户可见。"""

    id: int | None = Field(default=None, primary_key=True)
    owner_username: str = Field(index=True)
    username: str = Field(index=True)
    created_at: datetime = Field(default_factory=utcnow)


class BirthInput(SQLModel, table=True):
    """用户原始出生输入，一字不改地保存。"""

    id: int | None = Field(default=None, primary_key=True)
    person_id: int = Field(foreign_key="person.id", index=True)
    raw: dict = Field(sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=utcnow)


class NormalizedTime(SQLModel, table=True):
    """时间标准化结果（只读快照）。"""

    id: int | None = Field(default=None, primary_key=True)
    birth_input_id: int = Field(foreign_key="birthinput.id", index=True)
    policy_version: str
    result: dict = Field(sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=utcnow)


class Chart(SQLModel, table=True):
    """标准盘面外壳：原始输入 + 标准化输入 + 体系盘面 + 版本链。"""

    id: int | None = Field(default=None, primary_key=True)
    person_id: int = Field(foreign_key="person.id", index=True)
    system: str = "bazi"
    engine_name: str
    engine_version: str
    calendar_policy_version: str
    chart_schema_version: str
    input_raw: dict = Field(sa_column=Column(JSON))
    input_normalized: dict = Field(sa_column=Column(JSON))
    chart: dict = Field(sa_column=Column(JSON))
    warnings: list = Field(default_factory=list, sa_column=Column(JSON))
    source_refs: list = Field(default_factory=list, sa_column=Column(JSON))
    computed_at: datetime = Field(default_factory=utcnow)


class Reading(SQLModel, table=True):
    """规则解读（P0）/ AI 解读（P1）。只读。"""

    id: int | None = Field(default=None, primary_key=True)
    chart_id: int = Field(foreign_key="chart.id", index=True)
    source: str = "rule"  # rule / ai
    content: dict = Field(sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=utcnow)


class Setting(SQLModel, table=True):
    key: str = Field(primary_key=True)
    value: str


# ── P1：验证本（预注册 → 经历 → 四态裁决） ────────────────────

class Prediction(SQLModel, table=True):
    """预注册预测（Phase A）。创建即锁定：content 禁改，只能新增后验。

    两种来源：命盘/深读（chart_id）与占卜卦象（source + person_id）。
    """

    id: int | None = Field(default=None, primary_key=True)
    chart_id: int | None = Field(default=None, foreign_key="chart.id", index=True)
    reading_id: int | None = Field(default=None, foreign_key="reading.id")
    person_id: int | None = Field(default=None, foreign_key="person.id")
    source: str = ""  # liuyao / meihua / qimen / heming / chart / …
    content: dict = Field(sa_column=Column(JSON))
    content_hash: str
    status: str = "pending"  # pending / judged
    locked_at: datetime = Field(default_factory=utcnow)


class Experience(SQLModel, table=True):
    """人生经历记录（用于后验裁决）。"""

    id: int | None = Field(default=None, primary_key=True)
    person_id: int = Field(foreign_key="person.id", index=True)
    year: int
    domain: str = ""  # 事业/财富/婚恋/身心…
    event: str
    created_at: datetime = Field(default_factory=utcnow)


class Verification(SQLModel, table=True):
    """四态裁决：命中 / 部分命中 / 未命中 / 未知。"""

    id: int | None = Field(default=None, primary_key=True)
    prediction_id: int = Field(foreign_key="prediction.id", index=True)
    experience_id: int | None = Field(default=None, foreign_key="reading.id")
    verdict: str  # hit / partial / miss / unknown
    note: str = ""
    created_at: datetime = Field(default_factory=utcnow)


class AiCallLog(SQLModel, table=True):
    """AI 调用审计：只记摘要与哈希，不落敏感原文。"""

    id: int | None = Field(default=None, primary_key=True)
    mode: str  # deep / heming / liuyao …
    provider: str = ""
    model: str = ""
    chart_id: int | None = Field(default=None)
    prompt_hash: str = ""
    response_hash: str = ""
    duration_ms: int = 0
    status: str = "ok"  # ok / error / invalid
    error: str = ""
    created_at: datetime = Field(default_factory=utcnow)


# ── P4：地图风水 ─────────────────────────────────────────────

class GeoArea(SQLModel, table=True):
    """地图圈地记录 + 分析结果。"""

    id: int | None = Field(default=None, primary_key=True)
    person_id: int | None = Field(default=None, foreign_key="person.id")
    name: str = ""
    boundary: dict = Field(sa_column=Column(JSON))  # GeoJSON Polygon
    analysis: dict = Field(default_factory=dict, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=utcnow)


# ── 人生K线：名人案例库 ──────────────────────────────────────

class CelebrityCase(SQLModel, table=True):
    """名人命盘案例（种子数据，排盘由本引擎计算后存档）。"""

    id: int | None = Field(default=None, primary_key=True)
    slug: str = Field(index=True, unique=True)  # 原始数据 id
    name: str = Field(index=True)
    name_en: str = ""
    category: str = ""           # 体育/演艺/商业/科技/文学…
    birth_date: str = ""         # ISO 日期
    birth_place: str = ""
    longitude: float | None = Field(default=None)
    latitude: float | None = Field(default=None)
    gender: str = "male"
    accuracy: str = "full"       # full / day-only（时辰未知）
    four_pillars: dict = Field(default_factory=dict, sa_column=Column(JSON))   # 年/月/日/时
    chart_digest: dict = Field(default_factory=dict, sa_column=Column(JSON))   # 日主/十神/大运摘要
    kline_summary: dict = Field(default_factory=dict, sa_column=Column(JSON))  # 最佳/最差流年
    description: str = ""
    tags: list = Field(default_factory=list, sa_column=Column(JSON))
    analysis: dict | None = Field(default=None, sa_column=Column(JSON))  # AI 全量分析（版本化缓存）
    analysis_version: int = 0
    created_at: datetime = Field(default_factory=utcnow)
