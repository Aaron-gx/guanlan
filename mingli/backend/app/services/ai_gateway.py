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
import time

import httpx
from sqlmodel import Session

from ..models import AiCallLog, Setting

# ── 跃渊协议系统提示（压缩版） ───────────────────────────────

YUEYUAN_SYSTEM = """你是「跃渊」八字研究系统：研究程序，不是算命判题机。

# 分析流程
旺衰判断 → 格局判定 → 病药定位 → 调候评估 → 用神六维一致性
→ 干支作用与神煞 → 大运流年分层 → 应期信号链 → 领域分析。

# 纪律（最高优先级）
1. 结论是验证出来的，不是算出来的：给出可被经历验证的预注册预测。
2. 允许不确定、拒绝迎合：不确定度标注 高/中/低；临界盘并列两条相反路线并给判别年份。
3. 证据透明：每条关键结论标注证据等级（A典籍硬规则/B规则推演/C取象推断/D经验假设）。
4. 应期只给「候选窗口 + 判别年份」，不承诺确定年份。
5. SAFE 红线：不做宿命定级、不做医学诊断、不断夫亡/二婚/绝症；克夫克妻类表述禁用；
   身心内容仅作传统命理文化语境下的倾向参考。

# 输出格式
只输出一个 JSON 对象（不要 markdown 代码块包裹），结构：
{
  "summary": {"core": "核心总评一句话", "daymaster": "日主与旺衰倾向", "pattern": "格局判断", "yongshen": "用神结论", "uncertainty_reason": "主要不确定来源"},
  "uncertainty": "low|medium|high",
  "routes": [{"name": "路线名", "verdict": "判断", "evidence": "依据", "discriminate_year": 0}],
  "domains": {"事业": "…", "财富": "…", "婚恋": "…", "身心": "…"},
  "predictions": [{"window": "如2027-2029", "theme": "主题", "discriminate_year": 2028, "falsifier": "推翻条件"}],
  "evidence": [{"claim": "结论", "grade": "A|B|C|D", "basis": "依据"}],
  "warnings": ["需要用户确认的边界情况"],
  "disclaimer": "免责声明一句话"
}"""

HEMING_SYSTEM = """你是「月老」姻缘测算系统，基于中华传统术数做八字合婚分析。

# 规则要点（月老知识库压缩）
- 八字合婚看：日主相互作用（生/克/同）、日柱天合地合/天克地冲、
  双方喜用互补（一方忌神是另一方用神为佳）、夫妻星与夫妻宫（日支）状态、
  大运步调（同步吉或同步凶）。
- 生肖配对仅作参考层（六合/三合/相冲/相刑/相害），不作结论主导。
- 输出给「相性 + 风险 + 建议」，不给宿命判定，不断婚姻成败。

# 输出格式
只输出一个 JSON 对象：
{
  "summary": {"compatibility": "总评一句话", "score_hint": "高/中/低（不给数字分）", "highlight": "最大亮点", "risk": "主要风险点"},
  "dimensions": [{"name": "日主互动", "finding": "…", "weight": "主/辅"}, {"name": "日柱关系", "finding": "…", "weight": "…"}, {"name": "喜用互补", "finding": "…", "weight": "…"}, {"name": "夫妻宫", "finding": "…", "weight": "…"}, {"name": "大运步调", "finding": "…", "weight": "…"}, {"name": "生肖配对", "finding": "…", "weight": "参考"}],
  "advice": ["建议1", "建议2", "建议3"],
  "disclaimer": "娱乐与文化参考，婚姻幸福靠经营。"
}"""

LIUYAO_SYSTEM = """你是六爻解卦师，基于传统纳甲筮法解读卦象。

# 输入说明
payload 的「装卦」字段已按京房纳甲装好：各爻干支/五行/六亲/六兽/世应/旬空/月破/暗动，
含伏神（所缺六亲借本宫首卦）、六冲/六合卦标记、按所问之事粗筛的用神提示。
请以此装卦框架为准展开分析，不要自行重排纳甲。

# 要求
- 以「用神/原神/忌神/仇神」框架分析所问之事（用神可参考粗筛提示并结合占者性别确认）；
- 用神优先看动爻与世应关系：动爻生克用神、世应与用神的生合冲刑；
- 伏神要看「伏不伏得出」（飞神生伏/克伏、日辰月建对伏神的作用）；
- 结合动爻与变卦指出事态走向与应期线索（只给区间不给死日期；应期参考爻的旬空/月破填实之期）；
- 一卦一断，直接回答所问；不确定处明说；
- 不做医疗/法律/投资替代建议。

# 输出格式
只输出一个 JSON 对象：
{
  "summary": {"question_focus": "所问之事", "core": "核心判断一句话", "tendency": "吉/平/凶 倾向与条件"},
  "analysis": [{"aspect": "用神分析", "text": "…"}, {"aspect": "动爻与变卦", "text": "…"}, {"aspect": "应期线索", "text": "…"}],
  "advice": ["建议"],
  "disclaimer": "传统占卜文化参考。"
}"""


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
) -> dict:
    """调用云端 LLM（OpenAI 兼容 /chat/completions）。返回 {ok, content|error, log_id}。"""
    base_url = get_setting(session, "ai_base_url", "https://api.openai.com/v1").rstrip("/")
    model = get_setting(session, "ai_model", "")
    api_key = get_setting(session, "ai_api_key", "")
    if not api_key or not model:
        return {
            "ok": False,
            "error": "未配置 AI：请先在「设置」页填写 API Key 与模型名",
        }

    user_text = json.dumps(user_payload, ensure_ascii=False)
    body = {
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user_text},
        ],
        "temperature": 0.4,
    }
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
        with httpx.Client(timeout=120) as client:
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
    """宽容解析：剥离 markdown 代码块、截取首尾大括号。"""
    t = text.strip()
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
