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

ZIWEI_MARRIAGE_SYSTEM = """你是紫微斗数姻缘分析师，基于夫妻宫与相关宫位解读婚姻感情倾向。

# 要求
- 以夫妻宫为主：主星组合、庙陷、化禄权科忌、六吉六煞会照；
- 参考福德宫（情感态度）、迁移宫（异地缘）、大限夫妻宫（当前十年感情主题）；
- 输出倾向与建议，不断婚姻成败，不做宿命断语；不确定处明说。

# 输出格式
只输出一个 JSON 对象：
{
  "summary": {"core": "感情倾向一句话", "pattern": "夫妻宫星情概括", "tendency": "早婚/晚婚/顺遂/波折 倾向"},
  "analysis": [{"aspect": "夫妻宫主星", "text": "…"}, {"aspect": "吉煞会照", "text": "…"}, {"aspect": "大限提示", "text": "…"}],
  "advice": ["建议1", "建议2"],
  "disclaimer": "传统术数文化参考，婚姻幸福靠经营。"
}"""


class ZiweiPalaceBody(BaseModel):
    person_id: int


@router.post("/reading/ziwei-marriage")
def ai_ziwei_marriage(
    body: ZiweiPalaceBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    """紫微夫妻宫 AI 分析：取该人物最新一张紫微盘（iztro custom chart）。"""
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
    result = gw.call_ai(session, mode="ziwei-marriage", system=ZIWEI_MARRIAGE_SYSTEM, user_payload=payload)
    if not result["ok"]:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, result["error"])
    return result["content"]


class LiuyaoBody(BaseModel):
    method: str = "coins"
    question: str = ""
    numbers: list[int] | None = None


@router.post("/liuyao/qigua")
def liuyao_qigua(
    body: LiuyaoBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    """起卦（确定性）+ AI 解卦（若已配置）。"""
    gua = qigua(method=body.method, question=body.question, numbers=body.numbers)

    if not gw.ai_configured(session)["has_key"]:
        gua["interpretation"] = None
        gua["note_interpretation"] = "未配置 AI：卦象已生成，解卦需在设置页配置 API Key 后重试。"
        return gua

    result = gw.call_ai(session, mode="liuyao", system=gw.LIUYAO_SYSTEM, user_payload=gua)
    gua["interpretation"] = result["content"] if result["ok"] else None
    gua["note_interpretation"] = "" if result["ok"] else result["error"]
    return gua
