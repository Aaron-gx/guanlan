"""奇门遁甲：起局（vendor 引擎，确定性）+ AI 解局。"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlmodel import Session

from ..db import get_session
from ..engines.qimen.qimen_engine import build_output
from ..security import require_user
from ..services import ai_gateway as gw

router = APIRouter(prefix="/qimen", tags=["qimen"])


class QimenBody(BaseModel):
    question_type: str = Field(default="综合", max_length=40)  # 求财/出行/感情/事业…
    question_goal: str = Field(default="", max_length=200)
    time_input: str = ""  # 空 = 当前时间；或 "2026-03-24 10:30"
    calendar_type: str = Field(default="now", pattern="^(now|solar|lunar)$")
    location: dict = Field(default_factory=lambda: {"country": "中国", "timezone": "Asia/Shanghai"})


QIMEN_SYSTEM = """你是奇门遁甲解局师，基于传统「主流中转盘法（时家奇门）」解读盘面。

# 要求
- 以「用神」为纲：求财看生门/财星格局，出行看开门/伤门与方位，感情看六合/乙庚，事业看开门/值符，官司看惊门/值符；
- 结合天地盘干关系（伏吟/反吟/击刑/入墓）、门迫、格局长短吉凶；
- 明确回答所问之事的成败倾向与方位建议；不确定处明说；
- 不做医疗/法律/投资替代建议，不做绝对吉凶断语。

# 输出格式
只输出一个 JSON 对象：
{
  "summary": {"question_focus": "所问之事", "core": "核心判断一句话", "tendency": "吉/平/凶 倾向与条件"},
  "analysis": [{"aspect": "用神落宫", "text": "…"}, {"aspect": "格局吉凶", "text": "…"}, {"aspect": "方位建议", "text": "…"}],
  "advice": ["建议1", "建议2"],
  "disclaimer": "传统术数文化参考。"
}"""


@router.post("/pai")
def qimen_pai(
    body: QimenBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    payload = body.model_dump()
    payload["ruleset"] = "mainline-cn-v1"
    try:
        output = build_output(payload)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"起局失败：{e}") from e

    # AI 解局（已配置且要求解读时）
    if gw.ai_configured(session)["has_key"] and body.question_goal:
        result = gw.call_ai(session, mode="qimen", system=QIMEN_SYSTEM, user_payload={
            "所问": f"{body.question_type}：{body.question_goal}",
            "盘面": output["chart"],
            "历法": output.get("calendar", {}),
        })
        output["interpretation"] = result["content"] if result["ok"] else None
        output["note_interpretation"] = "" if result["ok"] else result["error"]
    else:
        output["interpretation"] = None
        output["note_interpretation"] = "卦局已生成；填写所问之事并配置 AI 后可解局。"
    return output
