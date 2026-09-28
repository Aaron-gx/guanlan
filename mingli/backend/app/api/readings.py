"""轻规则报告。"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlmodel import Session, select

from ..db import get_session
from ..models import Chart, Reading
from ..security import require_user
from ..services import access
from ..services.rule_reading import build_rule_reading

router = APIRouter(prefix="/reading", tags=["reading"])


class RuleReadingBody(BaseModel):
    chart_id: int


@router.post("/rule", status_code=201)
def create_rule_reading(
    body: RuleReadingBody,
    session: Session = Depends(get_session),
    username: str = Depends(require_user),
):
    chart = session.get(Chart, body.chart_id)
    if chart is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "命盘不存在")
    access.assert_person(session, chart.person_id, username)
    if chart.system != "bazi":
        # 紫微等 custom chart 的盘面结构不同，规则报告仅适用于八字盘
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "轻规则报告仅支持八字盘（该盘为 " + chart.system + "，请在对应体系页查看）",
        )

    # 同盘幂等：已有规则报告则直接返回（规则是确定性的，重算无意义）
    existing = session.exec(
        select(Reading)
        .where(Reading.chart_id == chart.id, Reading.source == "rule")  # type: ignore[union-attr]
        .order_by(Reading.id.desc())  # type: ignore[union-attr]
    ).first()
    if existing is not None:
        return {"id": existing.id, "chart_id": chart.id, **existing.content}

    content = build_rule_reading(
        {
            "chart": chart.chart,
            "engine_version": chart.engine_version,
        }
    )
    reading = Reading(chart_id=chart.id, source="rule", content=content)
    session.add(reading)
    session.commit()
    session.refresh(reading)
    return {"id": reading.id, "chart_id": chart.id, **content}


@router.get("/{reading_id}")
def get_reading(
    reading_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    r = session.get(Reading, reading_id)
    if r is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "报告不存在")
    if r.chart_id:
        access.assert_chart(session, r.chart_id, username)
    return {"id": r.id, "chart_id": r.chart_id, "source": r.source, **r.content}
