"""AI 深读（跃渊协议）/ 合婚 / 解卦 + AI 设置。"""
from __future__ import annotations

import hashlib
import json

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlmodel import Session, select

from ..db import get_session
from ..models import Chart, Person, Prediction, Reading
from ..security import require_user
from ..services import access
from ..services import ai_gateway as gw
from ..services.liuyao import qigua

router = APIRouter(tags=["ai"])


# ── 设置 ──────────────────────────────────────────────

class AiSettingsBody(BaseModel):
    ai_base_url: str = "https://api.openai.com/v1"
    ai_model: str = ""
    ai_api_key: str = ""  # 传空 = 不修改


@router.get("/ai/config")
def get_ai_config(session: Session = Depends(get_session), username: str = Depends(require_user)):
    cfg = gw.ai_configured(session)
    return {**cfg, "api_key_hint": "已配置" if cfg["has_key"] else "未配置"}


@router.post("/ai/config")
def save_ai_config(
    body: AiSettingsBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    gw.set_setting(session, "ai_base_url", body.ai_base_url.rstrip("/"))
    gw.set_setting(session, "ai_model", body.ai_model)
    if body.ai_api_key:  # 空串不覆盖已有 key
        gw.set_setting(session, "ai_api_key", body.ai_api_key)
    return {"ok": True}


# ── 深读（单盘） ─────────────────────────────────────

class DeepReadingBody(BaseModel):
    chart_id: int
    focus: str = ""  # 可选：想重点看的领域


@router.post("/reading/ai")
def ai_deep_reading(
    body: DeepReadingBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    chart = session.get(Chart, body.chart_id)
    if chart is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "命盘不存在")
    access.assert_person(session, chart.person_id, username)

    payload = gw.build_deep_payload(chart_row=chart)
    if body.focus:
        payload["任务"] += f" 用户重点关注：{body.focus}。"

    result = gw.call_ai(
        session, mode="deep", system=gw.YUEYUAN_SYSTEM, user_payload=payload, chart_id=chart.id
    )
    if not result["ok"]:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, result["error"])

    content = result["content"]
    content["source"] = "ai"
    reading = Reading(chart_id=chart.id, source="ai", content=content)
    session.add(reading)
    session.flush()

    # 预注册预测：AI 的 predictions 立即锁定为 Phase A（防篡改）
    preds = content.get("predictions") or []
    for p in preds:
        session.add(
            Prediction(
                chart_id=chart.id,
                reading_id=reading.id,
                content=p,
                content_hash=hashlib.sha256(json.dumps(p, ensure_ascii=False).encode()).hexdigest()[:16],
            )
        )
    session.commit()
    session.refresh(reading)
    return {"id": reading.id, "chart_id": chart.id, "predictions_locked": len(preds), **content}


# ── 合婚（双盘） ─────────────────────────────────────

class HemingBody(BaseModel):
    chart_a: int
    chart_b: int


@router.post("/reading/heming")
def ai_heming(
    body: HemingBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    charts = []
    for cid in (body.chart_a, body.chart_b):
        c = session.get(Chart, cid)
        if c is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"命盘 {cid} 不存在")
        access.assert_person(session, c.person_id, username)
        charts.append(c)

    payload = {
        "说明": "双方八字盘面（已真太阳时标准化）。做合婚分析。",
        "甲方": {"出生": charts[0].input_raw, "盘面": charts[0].chart},
        "乙方": {"出生": charts[1].input_raw, "盘面": charts[1].chart},
    }
    result = gw.call_ai(session, mode="heming", system=gw.HEMING_SYSTEM, user_payload=payload)
    if not result["ok"]:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, result["error"])
    content = result["content"]
    content["source"] = "ai-heming"
    reading = Reading(chart_id=charts[0].id, source="ai-heming", content=content)
    session.add(reading)
    session.commit()
    session.refresh(reading)
    return {"id": reading.id, **content}


# ── 解卦（六爻 + AI） ─────────────────────────────────


class ZiweiPalaceBody(BaseModel):
    person_id: int


@router.post("/reading/ziwei-marriage")
def ai_ziwei_marriage(
    body: ZiweiPalaceBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    """紫微夫妻宫 AI 分析：取该人物最新一张紫微盘（iztro custom chart）。"""
    access.assert_person(session, body.person_id, username)
    charts = session.exec(
        select(Chart).where(Chart.person_id == body.person_id, Chart.system == "ziwei").order_by(Chart.id.desc())  # type: ignore[union-attr]
    ).all()
    if not charts:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "该人物还没有紫微盘（先在紫微页排盘存档）")
    payload = {
        "说明": "紫微盘（iztro 前端引擎计算，时间口径复用后端真太阳时标准化）。重点分析夫妻宫。",
        "出生": charts[0].input_raw,
        "盘面": charts[0].chart,
    }
    result = gw.call_ai(session, mode="ziwei-marriage", system=gw.ZIWEI_MARRIAGE_SYSTEM, user_payload=payload)
    if not result["ok"]:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, result["error"])
    return result["content"]


class ZiweiOverallBody(BaseModel):
    person_id: int
    focus: str = ""  # 可选：想重点看的领域


@router.post("/reading/ziwei")
def ai_ziwei_overall(
    body: ZiweiOverallBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    """紫微全盘 AI 解读（白话向）：取该人物最新一张紫微盘（iztro custom chart）。"""
    access.assert_person(session, body.person_id, username)
    chart = session.exec(
        select(Chart).where(Chart.person_id == body.person_id, Chart.system == "ziwei").order_by(Chart.id.desc())  # type: ignore[union-attr]
    ).first()
    if chart is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "该人物还没有紫微盘（先在紫微页排盘存档）")

    payload = {
        "说明": "紫微盘（iztro 前端引擎计算，时间口径复用后端真太阳时标准化）。做面向新手的白话全盘解读。",
        "出生": chart.input_raw,
        "命盘": chart.chart,
    }
    if body.focus:
        payload["用户关注"] = body.focus
    result = gw.call_ai(
        session, mode="ziwei-overall", system=gw.ZIWEI_OVERALL_SYSTEM, user_payload=payload, chart_id=chart.id
    )
    if not result["ok"]:
        result = gw.call_ai(
            session, mode="ziwei-overall", system=gw.ZIWEI_OVERALL_SYSTEM, user_payload=payload,
            chart_id=chart.id, force_json=True,
        )
    if not result["ok"]:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, result["error"])
    content = result["content"]
    content["source"] = "ai-ziwei"
    reading = Reading(chart_id=chart.id, source="ai-ziwei", content=content)
    session.add(reading)
    session.commit()
    session.refresh(reading)
    return {"id": reading.id, "chart_id": chart.id, **content}


class LiuyaoBody(BaseModel):
    method: str = "coins"
    question: str = ""
    numbers: list[int] | None = None
    values: list[int] | None = None  # 现摇硬币模式：六次合计（各 6/7/8/9）


@router.post("/liuyao/qigua")
def liuyao_qigua(
    body: LiuyaoBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    """起卦（确定性）+ AI 解卦（若已配置）。AI 解析失败自动升级重试（force_json）。"""
    gua = qigua(method=body.method, question=body.question, numbers=body.numbers, values=body.values)

    if not gw.ai_configured(session)["has_key"]:
        gua["interpretation"] = None
        gua["note_interpretation"] = "未配置 AI：卦象已生成，解卦需在设置页配置 API Key 后重试。"
        return gua

    # 发给 AI 的 payload 只保留断卦所需字段：排除给 UI 看的 note/六爻展示行，
    # 避免小模型把说明性文字当结论复述（曾导致 JSON 解析失败）。
    ai_payload = {
        "说明": "依据下方装卦数据解卦。装卦为京房纳甲确定性结果，直接使用，不要重排。",
        "所问之事": body.question or "（未填写，作综合运势断）",
        "起卦方式": gua["source"],
        "起卦时间": gua["cast_at"],
        "装卦": gua["装卦"],
    }
    result = gw.call_ai(session, mode="liuyao", system=gw.LIUYAO_SYSTEM, user_payload=ai_payload)
    if not result["ok"]:
        # 重试链：① force_json（response_format+硬约束）→ ② 个别服务商不支持
        # response_format 时（请求层报错而非解析失败），退回普通调用再试一次。
        result = gw.call_ai(
            session, mode="liuyao", system=gw.LIUYAO_SYSTEM, user_payload=ai_payload, force_json=True
        )
        if not result["ok"] and result["error"].startswith("AI 调用失败"):
            result = gw.call_ai(session, mode="liuyao", system=gw.LIUYAO_SYSTEM, user_payload=ai_payload)
    gua["interpretation"] = result["content"] if result["ok"] else None
    gua["note_interpretation"] = (
        "" if result["ok"]
        else "本次 AI 解卦未成功（模型未按要求返回结构化结果），卦象与装卦不受影响；可稍后点「重新解卦」再试。"
    )
    return gua


class LiuyaoReinterpretBody(BaseModel):
    """重新解卦：卦象保持不变，仅重试 AI 解读。"""

    question: str = ""
    source: str = ""
    cast_at: str = ""
    zhuanggua: dict  # 装卦数据（原样传回）


@router.post("/liuyao/reinterpret")
def liuyao_reinterpret(
    body: LiuyaoReinterpretBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    """对既有卦象重试 AI 解卦（不重新起卦，确保同一卦反复解读）。"""
    if not gw.ai_configured(session)["has_key"]:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "未配置 AI：请先在「设置」页配置 API Key")
    ai_payload = {
        "说明": "依据下方装卦数据解卦。装卦为京房纳甲确定性结果，直接使用，不要重排。",
        "所问之事": body.question or "（未填写，作综合运势断）",
        "起卦方式": body.source or "（未知）",
        "起卦时间": body.cast_at or "",
        "装卦": body.zhuanggua,
    }
    result = gw.call_ai(session, mode="liuyao", system=gw.LIUYAO_SYSTEM, user_payload=ai_payload)
    if not result["ok"]:
        result = gw.call_ai(
            session, mode="liuyao", system=gw.LIUYAO_SYSTEM, user_payload=ai_payload, force_json=True
        )
    if not result["ok"]:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, result["error"])
    return {"interpretation": result["content"]}
