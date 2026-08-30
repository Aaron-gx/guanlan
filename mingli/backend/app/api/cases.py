# -*- coding: utf-8 -*-
"""名人案例库 API：列表 / 详情 / 与我的盘相似度比对。"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlmodel import Session, select

from ..db import get_session
from ..models import CelebrityCase, Chart
from ..security import require_user
from ..services import access
from ..services.cases_seed import seed_celebrities, similarity

router = APIRouter(prefix="/cases", tags=["cases"])


def _case_public(c: CelebrityCase, detail: bool = False) -> dict:
    base = {
        "id": c.id,
        "slug": c.slug,
        "name": c.name,
        "name_en": c.name_en,
        "category": c.category,
        "gender": c.gender,
        "birth_date": c.birth_date,
        "birth_place": c.birth_place,
        "four_pillars": c.four_pillars,
        "day_master": (c.chart_digest or {}).get("日主", ""),
        "day_master_element": (c.chart_digest or {}).get("日主五行", ""),
        "avg_score": (c.kline_summary or {}).get("avg_score"),
        "description": c.description,
        "tags": c.tags,
    }
    if detail:
        base["chart_digest"] = c.chart_digest
        base["kline_summary"] = c.kline_summary
        base["analysis"] = c.analysis
        base["analysis_version"] = c.analysis_version
    return base


@router.get("")
def list_cases(session: Session = Depends(get_session), username: str = Depends(require_user)):
    """案例列表（含分类汇总）。首次访问若表空则现场种子。"""
    cases = session.exec(select(CelebrityCase).order_by(CelebrityCase.id)).all()  # type: ignore[union-attr]
    if not cases:
        seed_celebrities(session)
        cases = session.exec(select(CelebrityCase).order_by(CelebrityCase.id)).all()  # type: ignore[union-attr]
    categories = sorted({c.category for c in cases if c.category})
    return {"total": len(cases), "categories": categories, "cases": [_case_public(c) for c in cases]}


@router.get("/similar/{chart_id}")
def similar_cases(
    chart_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    """与指定八字盘相似的名人案例（按匹配分降序，前10）。"""
    chart = session.get(Chart, chart_id)
    if chart is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "命盘不存在")
    if chart.system != "bazi":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "相似度比对仅支持八字命盘")
    access.assert_person(session, chart.person_id, username)
    my_pillars = chart.chart.get("四柱") or {}
    cases = session.exec(select(CelebrityCase)).all()
    rows = []
    for c in cases:
        if not c.four_pillars:
            continue
        sim = similarity(my_pillars, c.four_pillars)
        rows.append({**_case_public(c), "similarity": sim})
    rows.sort(key=lambda r: r["similarity"]["match_points"], reverse=True)
    return {"chart_id": chart_id, "my_pillars": my_pillars, "matches": rows[:10]}


@router.get("/{case_id}")
def case_detail(
    case_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    c = session.get(CelebrityCase, case_id)
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "案例不存在")
    return _case_public(c, detail=True)


# ── 名人 AI 全量分析（版本化缓存） ─────────────────────

class CaseAnalyzeBody(BaseModel):
    force: bool = False


@router.post("/{case_id}/analyze")
def analyze_case(
    case_id: int,
    body: CaseAnalyzeBody,
    session: Session = Depends(get_session),
    username: str = Depends(require_user),
):
    """AI 全量分析名人案例（六维+评分）；结果版本化缓存在行内，force 重算。"""
    from ..services import ai_gateway as gw
    from ..services.prompt_assets import get_prompt

    c = session.get(CelebrityCase, case_id)
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "案例不存在")
    if not c.four_pillars:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "该案例排盘数据缺失，无法分析")

    prompt = get_prompt("celebrity_ai")
    if c.analysis and c.analysis_version == prompt.version and not body.force:
        return {"from_cache": True, "case_id": c.id, "prompt_version": c.analysis_version, **c.analysis}

    if not gw.ai_configured(session)["has_key"]:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "未配置 AI：请先在「设置」页填写 API Key 与模型名")

    payload = {
        "说明": "名人案例：盘面由观澜引擎按真太阳时排定，生平摘要有原始来源描述。",
        "人物": {
            "姓名": c.name, "英文名": c.name_en, "类别": c.category,
            "出生": c.birth_date, "出生地": c.birth_place,
            "性别": c.gender, "生平摘要": c.description, "标签": c.tags,
        },
        "四柱": c.four_pillars,
        "十神": (c.chart_digest or {}).get("十神"),
        "大运摘要": (c.chart_digest or {}).get("大运"),
        "本地K线摘要": c.kline_summary,
        "任务": "按系统协议输出六维分析与关键发现。",
    }
    result = gw.call_ai(
        session, mode="celebrity", system=prompt.body, user_payload=payload,
        max_tokens=6000, timeout=300,
    )
    if not result["ok"]:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, result["error"])

    content = result["content"]
    c.analysis = content
    c.analysis_version = prompt.version
    session.add(c)
    session.commit()
    return {"from_cache": False, "case_id": c.id, "prompt_version": prompt.version, **content}
