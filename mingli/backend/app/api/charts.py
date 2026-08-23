"""八字排盘：原始输入 → 标准化 → 引擎 → 标准盘面入库。"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from ..db import get_session
from ..engines.bazi.adapter import paipan_from_raw
from ..models import BirthInput, Chart, NormalizedTime, Person
from ..security import require_user

router = APIRouter(prefix="/chart", tags=["chart"])


class BaziChartBody(BaseModel):
    person_id: int
    calendar_type: str = Field(default="solar", pattern="^(solar|lunar)$")
    year: int = Field(ge=1900, le=2100)
    month: int = Field(ge=1, le=12)
    day: int = Field(ge=1, le=31)
    hour: int = Field(ge=0, le=23)
    minute: int = Field(default=0, ge=0, le=59)
    is_leap_month: bool = False
    timezone: str = "Asia/Shanghai"
    longitude: float | None = Field(default=None, ge=70, le=140)
    birth_place: str = Field(default="", max_length=100)
    gender: str = Field(pattern="^(male|female)$")


def _chart_public(c: Chart, person: Person | None = None) -> dict:
    data = {
        "id": c.id,
        "person_id": c.person_id,
        "system": c.system,
        "engine_name": c.engine_name,
        "engine_version": c.engine_version,
        "calendar_policy_version": c.calendar_policy_version,
        "chart_schema_version": c.chart_schema_version,
        "input_raw": c.input_raw,
        "input_normalized": c.input_normalized,
        "chart": c.chart,
        "warnings": c.warnings,
        "source_refs": c.source_refs,
        "computed_at": c.computed_at.isoformat(),
    }
    if person is not None:
        data["person"] = {
            "id": person.id,
            "name": person.name,
            "gender": person.gender,
            "relation": person.relation,
        }
    return data


@router.post("/bazi", status_code=201)
def create_bazi_chart(
    body: BaziChartBody,
    session: Session = Depends(get_session),
    username: str = Depends(require_user),
):
    person = session.get(Person, body.person_id)
    if person is None or person.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "人物不存在")

    raw = body.model_dump(exclude={"person_id"})
    raw["gender"] = body.gender  # person.gender 仅作默认，以请求为准
    outer = paipan_from_raw(raw)

    birth_input = BirthInput(person_id=person.id, raw=raw)
    session.add(birth_input)
    session.flush()

    normalized = NormalizedTime(
        birth_input_id=birth_input.id,
        policy_version=outer["calendar_policy_version"],
        result=outer["input_normalized"],
    )
    session.add(normalized)
    session.flush()

    chart = Chart(
        person_id=person.id,
        system=outer["system"],
        engine_name=outer["engine_name"],
        engine_version=outer["engine_version"],
        calendar_policy_version=outer["calendar_policy_version"],
        chart_schema_version=outer["chart_schema_version"],
        input_raw=outer["input_raw"],
        input_normalized=outer["input_normalized"],
        chart=outer["chart"],
        warnings=outer["warnings"],
        source_refs=outer["source_refs"],
    )
    session.add(chart)
    # 同步档案出生信息快照，供下次排盘回填（历史输入仍在 BirthInput 留痕）
    person.birth_profile = raw
    session.add(person)
    session.commit()
    session.refresh(chart)
    return _chart_public(chart, person)


@router.get("/{chart_id}")
def get_chart(
    chart_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    c = session.get(Chart, chart_id)
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "命盘不存在")
    person = session.get(Person, c.person_id)
    return _chart_public(c, person)


class CustomChartBody(BaseModel):
    person_id: int
    system: str = Field(pattern="^(ziwei)$")  # 前端引擎计算类体系（紫微用 iztro）
    engine_name: str
    engine_version: str
    input_raw: dict
    input_normalized: dict = {}
    chart: dict
    warnings: list = []
    source_refs: list = []


@router.post("/custom", status_code=201)
def create_custom_chart(
    body: CustomChartBody,
    session: Session = Depends(get_session),
    username: str = Depends(require_user),
):
    """前端引擎体系的盘面入库（紫微：iztro，时间口径仍以后端标准化为准）。"""
    from .. import config as app_config

    person = session.get(Person, body.person_id)
    if person is None or person.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "人物不存在")
    chart = Chart(
        person_id=person.id,
        system=body.system,
        engine_name=body.engine_name,
        engine_version=body.engine_version,
        calendar_policy_version=app_config.CALENDAR_POLICY_VERSION,
        chart_schema_version=app_config.CHART_SCHEMA_VERSION,
        input_raw=body.input_raw,
        input_normalized=body.input_normalized,
        chart=body.chart,
        warnings=body.warnings,
        source_refs=body.source_refs or [
            {"name": "iztro", "url": "https://github.com/SylarLong/iztro", "license": "MIT"}
        ],
    )
    session.add(chart)
    session.commit()
    session.refresh(chart)
    return _chart_public(chart, person)


@router.get("/person/{person_id}/all")
def list_person_charts(
    person_id: int,
    session: Session = Depends(get_session),
    username: str = Depends(require_user),
):
    charts = session.exec(
        select(Chart).where(Chart.person_id == person_id).order_by(Chart.id.desc())  # type: ignore[union-attr]
    ).all()
    return [
        {
            "id": c.id,
            "system": c.system,
            "computed_at": c.computed_at.isoformat(),
            "summary": {
                "四柱": c.chart.get("四柱", {}),
                "乾造坤造": "乾造" if c.input_raw.get("gender") == "male" else "坤造",
            },
        }
        for c in charts
    ]
