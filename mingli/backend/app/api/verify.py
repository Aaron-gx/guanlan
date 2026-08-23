"""验证本：预注册预测（锁定）/ 经历记录 / 四态裁决。"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from ..db import get_session
from ..models import Chart, Experience, Person, Prediction, Verification
from ..security import require_user

router = APIRouter(tags=["verify"])

VERDICTS = {"hit": "命中", "partial": "部分命中", "miss": "未命中", "unknown": "未知"}


@router.get("/verify/predictions")
def list_predictions(
    chart_id: int | None = None,
    session: Session = Depends(get_session),
    username: str = Depends(require_user),
):
    q = select(Prediction).order_by(Prediction.id.desc())  # type: ignore[union-attr]
    if chart_id:
        q = q.where(Prediction.chart_id == chart_id)
    preds = session.exec(q).all()
    out = []
    for p in preds:
        chart = session.get(Chart, p.chart_id)
        person = session.get(Person, chart.person_id) if chart else None
        verifs = session.exec(
            select(Verification).where(Verification.prediction_id == p.id)  # type: ignore[union-attr]
        ).all()
        out.append(
            {
                "id": p.id,
                "chart_id": p.chart_id,
                "person": person.name if person else "?",
                "content": p.content,
                "content_hash": p.content_hash,
                "status": p.status,
                "locked_at": p.locked_at.isoformat(),
                "verdicts": [
                    {"verdict": VERDICTS.get(v.verdict, v.verdict), "note": v.note, "at": v.created_at.isoformat()}
                    for v in verifs
                ],
            }
        )
    return out


class ExperienceBody(BaseModel):
    person_id: int
    year: int = Field(ge=1900, le=2100)
    domain: str = ""
    event: str = Field(min_length=2, max_length=500)


@router.post("/verify/experience", status_code=201)
def add_experience(
    body: ExperienceBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    person = session.get(Person, body.person_id)
    if person is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "人物不存在")
    exp = Experience(person_id=body.person_id, year=body.year, domain=body.domain, event=body.event)
    session.add(exp)
    session.commit()
    session.refresh(exp)
    return {"id": exp.id}


@router.get("/verify/experience/{person_id}")
def list_experience(
    person_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    exps = session.exec(
        select(Experience).where(Experience.person_id == person_id).order_by(Experience.year)  # type: ignore[union-attr]
    ).all()
    return [
        {"id": e.id, "year": e.year, "domain": e.domain, "event": e.event, "created_at": e.created_at.isoformat()}
        for e in exps
    ]


class JudgeBody(BaseModel):
    prediction_id: int
    verdict: str  # hit / partial / miss / unknown
    note: str = ""
    experience_id: int | None = None


@router.post("/verify/judge", status_code=201)
def judge(
    body: JudgeBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    if body.verdict not in VERDICTS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "verdict 须为 hit/partial/miss/unknown")
    pred = session.get(Prediction, body.prediction_id)
    if pred is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "预测不存在")

    v = Verification(
        prediction_id=pred.id,
        experience_id=body.experience_id,
        verdict=body.verdict,
        note=body.note,
    )
    pred.status = "judged"
    session.add(v)
    session.add(pred)
    session.commit()
    session.refresh(v)
    return {"id": v.id, "verdict": VERDICTS[body.verdict]}
