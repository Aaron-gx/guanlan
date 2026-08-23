"""今日速览/黄历、医养（五运六气/子午流注）、风水（飞星/峦头/圈地）。"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from ..db import get_session
from ..models import Chart, GeoArea, Person
from ..security import require_user
from ..services import daily as daily_svc
from ..services import fengshui as fs
from ..services import medical as med

router = APIRouter(tags=["misc"])


# ── 今日速览 / 黄历 ──────────────────────────────────

@router.get("/daily/{person_id}")
def daily_overview(person_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)):
    """基于某人最新八字盘的今日速览。"""
    chart = session.exec(
        select(Chart).where(Chart.person_id == person_id).order_by(Chart.id.desc())  # type: ignore[union-attr]
    ).first()
    if chart is None:
        raise HTTPException(404, "该人物暂无八字盘")
    out = daily_svc.daily_overview(chart)
    person = session.get(Person, person_id)
    out["person"] = {"id": person.id, "name": person.name} if person else None
    return out


@router.get("/almanac")
def almanac(username: str = Depends(require_user)):
    return daily_svc.almanac()


# ── 医养 ─────────────────────────────────────────────

@router.get("/medical/wuyun-liuqi/{year}")
def wuyun_liuqi(year: int, username: str = Depends(require_user)):
    return med.wuyun_liuqi(year)


@router.get("/medical/ziwoo-liuzhu")
def ziwoo_liuzhu(hour: int | None = None, username: str = Depends(require_user)):
    return med.ziwoo_liuzhu(hour)


# ── 风水 ─────────────────────────────────────────────

class FeixingBody(BaseModel):
    year: int
    zhou: str  # 24 山，如 子
    xiang: str  # 如 午


@router.post("/fengshui/feixing")
def feixing(body: FeixingBody, username: str = Depends(require_user)):
    return fs.xuanxuang_feixing(body.year, body.zhou, body.xiang)


class LuantouBody(BaseModel):
    samples: list[dict] = []  # [{lat, lng, elevation}] 兼容旧调用
    points: list[list[float]] = []  # [[lng, lat], ...] 新：高程由后端代理采样


@router.post("/fengshui/luantou")
def luantou(body: LuantouBody, username: str = Depends(require_user)):
    samples = body.samples
    if body.points:
        import json
        import urllib.request

        if len(body.points) > 100:
            raise HTTPException(400, "高程采样点最多 100 个")
        locations = "|".join(f"{lat:.5f},{lng:.5f}" for lng, lat in body.points)
        req = urllib.request.Request(
            "https://api.opentopodata.org/v1/srtm90m",
            data=json.dumps({"locations": locations}).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.loads(resp.read().decode())
        except Exception as e:  # noqa: BLE001
            raise HTTPException(502, f"高程服务不可用，请稍后重试（{e}）")
        results = data.get("results") or []
        if len(results) != len(body.points):
            raise HTTPException(502, "高程服务返回点数不符")
        samples = []
        for (lng, lat), r in zip(body.points, results):
            if r.get("elevation") is None:
                raise HTTPException(502, "高程数据缺失（点位可能落在海域）")
            samples.append({"lng": lng, "lat": lat, "elevation": r["elevation"]})
    return fs.luantou_analysis(samples)


class GeoAreaBody(BaseModel):
    name: str = ""
    person_id: int | None = None
    boundary: dict  # GeoJSON Polygon
    analysis: dict = {}


@router.post("/fengshui/area", status_code=201)
def save_area(body: GeoAreaBody, session: Session = Depends(get_session), username: str = Depends(require_user)):
    area = GeoArea(name=body.name, person_id=body.person_id, boundary=body.boundary, analysis=body.analysis)
    session.add(area)
    session.commit()
    session.refresh(area)
    return {"id": area.id}


@router.get("/fengshui/areas")
def list_areas(session: Session = Depends(get_session), username: str = Depends(require_user)):
    areas = session.exec(select(GeoArea).order_by(GeoArea.id.desc())).all()  # type: ignore[union-attr]
    return [
        {
            "id": a.id,
            "name": a.name,
            "person_id": a.person_id,
            "boundary": a.boundary,
            "analysis": a.analysis,
            "created_at": a.created_at.isoformat(),
        }
        for a in areas
    ]
