"""占卜与择日 API：择日（zeri）、梅花易数（meihua）、姻缘（yinyuan：生肖/桃花/签）。"""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from ..db import get_session
from ..models import Chart
from ..security import require_user
from ..services import access
from ..services import ai_gateway as gw
from ..services import meihua, yinyuan, zeri

router = APIRouter(tags=["divination"])


# ── 择日 ──────────────────────────────────────────────

@router.get("/zeri/day/{day}")
def zeri_day(day: str, username: str = Depends(require_user)):
    try:
        d = date.fromisoformat(day)
    except ValueError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "日期格式应为 YYYY-MM-DD")
    return zeri.day_info(d)


@router.get("/zeri/recommend")
def zeri_recommend(
    event: str,
    start: str | None = None,
    days: int = 14,
    username: str = Depends(require_user),
):
    try:
        s = date.fromisoformat(start) if start else date.today()
    except ValueError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "start 日期格式应为 YYYY-MM-DD")
    try:
        return zeri.recommend(event, s, days=min(max(days, 1), 120))
    except ValueError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e))


# ── 梅花易数 ─────────────────────────────────────────

MEIHUA_SYSTEM = """你是梅花易数解卦师，以体用生克为纲解读卦象。

# 要求
- 按体用五行生克定吉凶框架（用生体/比和吉，体克用小吉，体生用小耗，用克体不吉）；
- 结合本卦卦名卦义（事之始）、互卦（过程）、变卦（结果）分阶段解读；
- 直接回答所问之事；应期只给区间不给死日期；不确定处明说。

# 输出格式
只输出一个 JSON 对象：
{
  "summary": {"question_focus": "所问之事", "core": "核心判断一句话", "tendency": "吉/平/凶 倾向与条件"},
  "analysis": [{"aspect": "体用生克", "text": "…"}, {"aspect": "卦象演进", "text": "本卦→互卦→变卦的解读"}, {"aspect": "应期线索", "text": "…"}],
  "advice": ["建议"],
  "disclaimer": "传统占卜文化参考。"
}"""


class MeihuaBody(BaseModel):
    method: str = Field(default="time", pattern="^(time|numbers)$")
    question: str = ""
    numbers: list[int] | None = None


@router.post("/meihua/qigua")
def meihua_qigua(
    body: MeihuaBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    try:
        gua = meihua.qigua(method=body.method, numbers=body.numbers, question=body.question)
    except ValueError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e))

    if gw.ai_configured(session)["has_key"]:
        result = gw.call_ai(session, mode="meihua", system=MEIHUA_SYSTEM, user_payload=gua)
        gua["interpretation"] = result["content"] if result["ok"] else None
        gua["note_interpretation"] = "" if result["ok"] else result["error"]
    else:
        gua["interpretation"] = None
        gua["note_interpretation"] = "未配置 AI：卦象已生成，解卦需在设置页配置后重试。"
    return gua


# ── 姻缘：生肖配对 / 桃花 / 签 ────────────────────────

class ZodiacBody(BaseModel):
    a_year_zhi: str = Field(min_length=1, max_length=1)
    b_year_zhi: str = Field(min_length=1, max_length=1)


@router.post("/yinyuan/zodiac")
def yinyuan_zodiac(body: ZodiacBody, username: str = Depends(require_user)):
    if body.a_year_zhi not in yinyuan.ZHI or body.b_year_zhi not in yinyuan.ZHI:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "年支应为子丑寅卯等十二地支之一")
    return yinyuan.zodiac_match(body.a_year_zhi, body.b_year_zhi)


@router.post("/yinyuan/taohua/{person_id}")
def yinyuan_taohua(
    person_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    access.assert_person(session, person_id, username)
    charts = session.exec(
        select(Chart).where(Chart.person_id == person_id, Chart.system == "bazi").order_by(Chart.id.desc())  # type: ignore[union-attr]
    ).all()
    if not charts:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "该人物还没有八字盘，桃花分析需要先排盘")
    return yinyuan.taohua_chart(charts[0].chart)


class QianBody(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    question: str = Field(default="姻缘", max_length=100)


@router.post("/yinyuan/qian")
def yinyuan_qian(body: QianBody, username: str = Depends(require_user)):
    return yinyuan.draw_stick(name=body.name, question=body.question)
