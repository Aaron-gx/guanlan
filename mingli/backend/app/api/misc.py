"""今日速览/黄历、医养（五运六气/子午流注）、风水（飞星/峦头/圈地）、站内搜索。"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, or_, select

from ..db import get_session
from ..models import CelebrityCase, Chart, Experience, GeoArea, Person
from ..security import require_user
from ..services import access
from ..services import daily as daily_svc
from ..services import fengshui as fs
from ..services import medical as med

router = APIRouter(tags=["misc"])

# 高程采样固定上游（服务端代理；目标域名硬编码，不接受任何外部输入指定）
ELEVATION_API_URL = "https://api.opentopodata.org/v1/srtm90m"
ELEVATION_HOST = "api.opentopodata.org"


def _elevation_fetch(locations: str) -> dict:
    """高程采样代理，带 SSRF 边界防护：
    仅允许 https + 固定域名，DNS 解析结果阻断私网/环回/链路本地/保留地址，禁止跟随重定向。"""
    import ipaddress
    import json
    import socket
    import urllib.error
    import urllib.parse
    import urllib.request

    parsed = urllib.parse.urlsplit(ELEVATION_API_URL)
    if parsed.scheme != "https" or parsed.hostname != ELEVATION_HOST:
        raise HTTPException(502, "高程上游配置异常")
    try:
        infos = socket.getaddrinfo(parsed.hostname, 443)
    except OSError as e:
        raise HTTPException(502, f"高程上游域名解析失败（{e}）")
    for info in infos:
        addr = ipaddress.ip_address(info[4][0])
        if addr.is_private or addr.is_loopback or addr.is_link_local or addr.is_reserved or addr.is_multicast:
            raise HTTPException(502, "高程上游解析到非公网地址，已阻断")

    class _NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D102
            raise urllib.error.HTTPError(newurl, code, "重定向已阻断", headers, fp)

    req = urllib.request.Request(
        ELEVATION_API_URL,
        data=json.dumps({"locations": locations}).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    opener = urllib.request.build_opener(_NoRedirect)
    with opener.open(req, timeout=20) as resp:
        return json.loads(resp.read().decode())


# ── 站内搜索（人物 / 名人案例） ────────────────────────

@router.get("/search")
def search_all(
    q: str,
    session: Session = Depends(get_session),
    username: str = Depends(require_user),
):
    """关键词搜索：人物档案（含命盘提示）与名人案例。"""
    kw = q.strip()
    if not kw:
        return {"q": q, "persons": [], "cases": []}

    persons = session.exec(
        select(Person).where(Person.name.contains(kw), Person.deleted_at == None)  # type: ignore[union-attr]  # noqa: E712
        .order_by(Person.id)
        .limit(60)
    ).all()
    persons = [p for p in persons if access.can_read_person(session, p, username)][:20]
    person_rows = []
    for p in persons:
        charts = session.exec(
            select(Chart).where(Chart.person_id == p.id).order_by(Chart.id.desc())  # type: ignore[union-attr]
        ).all()
        bazi = next((c for c in charts if c.system == "bazi"), None)
        exps = session.exec(
            select(Experience).where(Experience.person_id == p.id).order_by(Experience.year)  # type: ignore[union-attr]
        ).all()
        person_rows.append({
            "id": p.id, "name": p.name, "gender": p.gender, "relation": p.relation,
            "bazi_chart_id": bazi.id if bazi else None,
            "experiences": [{"year": e.year, "domain": e.domain, "event": e.event} for e in exps],
            "chart_count": len(charts),
        })

    cases = session.exec(
        select(CelebrityCase).where(
            or_(
                CelebrityCase.name.contains(kw),        # type: ignore[union-attr]
                CelebrityCase.name_en.contains(kw),     # type: ignore[union-attr]
                CelebrityCase.category.contains(kw),    # type: ignore[union-attr]
            )
        ).order_by(CelebrityCase.id)
        .limit(20)
    ).all()
    case_rows = [
        {"id": c.id, "name": c.name, "name_en": c.name_en, "category": c.category,
         "day_master": (c.chart_digest or {}).get("日主", "")}
        for c in cases
    ]
    return {"q": q, "persons": person_rows, "cases": case_rows}


# ── 今日速览 / 黄历 ──────────────────────────────────

@router.get("/daily/{person_id}")
def daily_overview(person_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)):
    """基于某人最新八字盘的今日速览。"""
    access.assert_person(session, person_id, username)
    chart = session.exec(
        select(Chart)
        .where(Chart.person_id == person_id, Chart.system == "bazi")  # type: ignore[union-attr]
        .order_by(Chart.id.desc())  # type: ignore[union-attr]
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
        import math

        if len(body.points) > 100:
            raise HTTPException(400, "高程采样点最多 100 个")
        for pair in body.points:
            if len(pair) != 2 or not all(math.isfinite(v) for v in pair):
                raise HTTPException(422, "采样点须为有限的 [经度, 纬度] 数值对")
        locations = "|".join(f"{lat:.5f},{lng:.5f}" for lng, lat in body.points)
        try:
            data = _elevation_fetch(locations)
        except HTTPException:
            raise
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
    areas = [
        a for a in areas
        if a.person_id is None or access.can_read_person(session, session.get(Person, a.person_id), username)
    ]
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
