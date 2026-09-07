"""AI Gateway（P1）：云端 LLM 统一出口。

原则（对应《P0 技术设计草案》第七章）：
- 前端不持有 API Key，密钥存 Setting 表（本地 SQLite）；
- 发送前可预览 payload（构建结果返回给前端确认）；
- 结果要求结构化 JSON，解析失败不写入验证本；
- 全程审计（AiCallLog：哈希/时长/状态，不落敏感原文）。

协议：跃渊 SKILL v1.8 的工程化压缩版（证据分级/不确定度/SAFE 红线）。
"""
from __future__ import annotations

import hashlib
import json
import re
import time

import httpx
from sqlmodel import Session

from ..models import AiCallLog, Setting

# ── 跃渊协议系统提示（压缩版） ───────────────────────────────
# 提示词已资产化至 app/prompts/*.md（deep_bazi / heming / liuyao / ziwei_marriage / kline_ai），
# 由 prompt_assets 统一加载；此处保留同名常量以兼容既有引用。

from .prompt_assets import get_prompt  # noqa: E402

YUEYUAN_SYSTEM = get_prompt("deep_bazi").body
HEMING_SYSTEM = get_prompt("heming").body
LIUYAO_SYSTEM = get_prompt("liuyao").body
ZIWEI_MARRIAGE_SYSTEM = get_prompt("ziwei_marriage").body
ZIWEI_OVERALL_SYSTEM = get_prompt("ziwei_overall").body


def get_setting(session: Session, key: str, default: str = "") -> str:
    s = session.get(Setting, key)
    return s.value if s else default


def set_setting(session: Session, key: str, value: str) -> None:
    s = session.get(Setting, key)
    if s:
        s.value = value
    else:
        s = Setting(key=key, value=value)
    session.add(s)
    session.commit()


def ai_configured(session: Session) -> dict:
    return {
        "base_url": get_setting(session, "ai_base_url", "https://api.openai.com/v1"),
        "model": get_setting(session, "ai_model", ""),
        "has_key": bool(get_setting(session, "ai_api_key")),
    }


def _hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def call_ai(
    session: Session,
    *,
    mode: str,
    system: str,
    user_payload: dict,
    chart_id: int | None = None,
    max_tokens: int | None = None,
    timeout: int = 120,
    force_json: bool = False,
) -> dict:
    """调用云端 LLM（OpenAI 兼容 /chat/completions）。返回 {ok, content|error, log_id}。

    force_json=True 用于首次解析失败后的重试：请求 response_format=json_object，
    并在用户消息尾部追加「只输出 JSON」的硬约束，约束小模型不复述输入。
    """
    base_url = get_setting(session, "ai_base_url", "https://api.openai.com/v1").rstrip("/")
    model = get_setting(session, "ai_model", "")
    api_key = get_setting(session, "ai_api_key", "")
    if not api_key or not model:
        return {
            "ok": False,
            "error": "未配置 AI：请先在「设置」页填写 API Key 与模型名",
        }

    user_text = json.dumps(user_payload, ensure_ascii=False)
    if force_json:
        user_text += "\n\n（硬性要求：你的回复必须是且仅是一个 JSON 对象。不要复述输入数据，不要解释，直接以 { 开始输出。）"
    body = {
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user_text},
        ],
        "temperature": 0.4,
    }
    if force_json:
        body["response_format"] = {"type": "json_object"}
    if max_tokens:
        body["max_tokens"] = max_tokens
    started = time.time()
    log = AiCallLog(
        mode=mode,
        provider=base_url,
        model=model,
        chart_id=chart_id,
        prompt_hash=_hash(user_text),
        status="ok",
    )
    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(
                f"{base_url}/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json=body,
            )
        resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"]
        log.response_hash = _hash(content)
    except Exception as e:  # noqa: BLE001
        log.status = "error"
        log.error = str(e)[:200]
        log.duration_ms = int((time.time() - started) * 1000)
        session.add(log)
        session.commit()
        return {"ok": False, "error": f"AI 调用失败：{log.error}"}

    log.duration_ms = int((time.time() - started) * 1000)
    session.add(log)
    session.commit()

    parsed = _parse_json(content)
    if parsed is None:
        # 标记 invalid：不把自由文本当结论用
        log.status = "invalid"
        session.add(log)
        session.commit()
        return {
            "ok": False,
            "error": "AI 返回内容无法解析为结构化 JSON，已拒绝采信（原文前200字）：" + content[:200],
        }
    return {"ok": True, "content": parsed, "raw": content, "log_id": log.id}


def _parse_json(text: str) -> dict | None:
    """宽容解析：剥离推理模型 <think> 段、markdown 代码块、截取首尾大括号。"""
    t = text.strip()
    t = re.sub(r"<think>.*?</think>", "", t, flags=re.DOTALL)
    t = t.strip()
    if t.startswith("```"):
        t = t.split("\n", 1)[1] if "\n" in t else t
        t = t.rsplit("```", 1)[0]
    s, e = t.find("{"), t.rfind("}")
    if s == -1 or e <= s:
        return None
    try:
        obj = json.loads(t[s : e + 1])
        return obj if isinstance(obj, dict) else None
    except json.JSONDecodeError:
        return None


def build_deep_payload(chart_row) -> dict:
    """深读 payload：标准化输入 + 盘面 + 规则报告摘要（脱敏：不带姓名）。"""
    from ..services.rule_reading import build_rule_reading

    outer = {
        "input_raw": chart_row.input_raw,
        "input_normalized": chart_row.input_normalized,
        "chart": chart_row.chart,
    }
    rule = build_rule_reading({"chart": chart_row.chart, "engine_version": chart_row.engine_version})
    return {
        "说明": "出生信息已做真太阳时标准化，盘面为确定性引擎输出，规则粗筛供参照。",
        "出生": {
            "性别": chart_row.input_raw.get("gender"),
            "历法": chart_row.input_raw.get("calendar_type"),
            "真太阳时": chart_row.input_normalized.get("true_solar_datetime"),
            "出生地": chart_row.input_normalized.get("birth_place") or "未提供",
            "时支": chart_row.input_normalized.get("hour_branch"),
        },
        "盘面": chart_row.chart,
        "规则粗筛": {
            "调候": rule["tiaohou"]["yongshen"],
            "旺衰四项": {k: rule["wangshuai"][k] for k in ("得令", "得地", "得生", "得助", "tendency")},
            "月令定格": rule["geju"]["格局"],
        },
        "任务": "按系统协议完成完整深度分析，重点输出可验证的预注册预测。",
    }
