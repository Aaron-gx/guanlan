# -*- coding: utf-8 -*-
"""人生K线 API：本地确定性K线（免AI）+ AI 深批（SSE 流式，stream=0 退化为普通 JSON）。

协议（SSE）：
  event: progress  data: {"stage": "...", "message": "..."}
  event: complete  data: {…最终K线结果}
  event: error     data: {"code": "...", "message": "..."}（仅在盘不存在等硬错误时）
AI 结果校验修复在服务端完成：OHLC 一律按 score 重导、缺年本地补齐、AI 点不足 30 整体回退本地，
页面永不白屏。AI 结果幂等存档为 Reading(source="kline-ai")。
"""
from __future__ import annotations

import json
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlmodel import Session, select

from ..db import engine, get_session
from ..models import Chart, Person, Reading
from ..security import require_user
from ..services import access
from ..services import ai_gateway as gw
from ..services import kline
from ..services.prompt_assets import get_prompt

router = APIRouter(prefix="/kline", tags=["kline"])

KLINE_READING_SOURCE = "kline-ai"


def _load_bazi_chart(session: Session, chart_id: int, username: str = "") -> Chart:
    """加载八字盘并校验当前用户对其档案的访问权（多用户隔离）。"""
    chart = session.get(Chart, chart_id)
    if chart is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "命盘不存在")
    if chart.system != "bazi":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "人生K线仅支持八字命盘")
    if username:
        access.assert_person(session, chart.person_id, username)
    return chart


def _person_brief(session: Session, chart: Chart) -> dict | None:
    p = session.get(Person, chart.person_id) if chart.person_id else None
    if not p:
        return None
    return {"id": p.id, "name": p.name, "gender": (p.birth_profile or {}).get("gender") if isinstance(p.birth_profile, dict) else None}


def _latest_kline_reading(session: Session, chart_id: int) -> Reading | None:
    stmt = (
        select(Reading)
        .where(Reading.chart_id == chart_id, Reading.source == KLINE_READING_SOURCE)
        .order_by(Reading.id.desc())  # type: ignore[union-attr]
    )
    return session.exec(stmt).first()


# ── 本地确定性K线 ──────────────────────────────────────

# 当日缓存：yearly/monthly/daily_score/crypto_local 均为确定性数据且仅随「当天」变化，
# 同一进程内按 chart_id 缓存（带日期戳），重复打开页面不再重算约 200 次历法推步。
_KLINE_CACHE: dict[int, tuple[str, dict]] = {}
_KLINE_CACHE_MAX = 64


def _cached_local_kline(chart: Chart) -> dict:
    today = datetime.now().date().isoformat()
    hit = _KLINE_CACHE.get(chart.id)
    if hit and hit[0] == today:
        return hit[1]
    timeline = kline.build_life_timeline(chart)
    out = {
        "yearly": kline.generate_yearly(chart, timeline),
        "monthly": kline.generate_monthly(chart),
        "daily_score": kline.daily_fortune_score(chart),
        "crypto_local": kline.crypto_fortune_local(chart),
    }
    if len(_KLINE_CACHE) >= _KLINE_CACHE_MAX:
        _KLINE_CACHE.pop(next(iter(_KLINE_CACHE)))
    _KLINE_CACHE[chart.id] = (today, out)
    return out


@router.get("/{chart_id}")
def get_local_kline(
    chart_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    chart = _load_bazi_chart(session, chart_id, username)
    ai_reading = _latest_kline_reading(session, chart_id)
    return {
        "chart_id": chart.id,
        "person": _person_brief(session, chart),
        "engine_name": chart.engine_name,
        "engine_version": chart.engine_version,
        "four_pillars": chart.chart.get("四柱"),
        "dayun": chart.chart.get("大运") or [],
        **_cached_local_kline(chart),
        "ai_reading": (
            {"id": ai_reading.id, "content": ai_reading.content, "computed_at": ai_reading.created_at.isoformat()}
            if ai_reading
            else None
        ),
    }


# ── 扩展数据：日K线 / 年度报告 ─────────────────────────

@router.get("/{chart_id}/daily")
def get_daily_kline(
    chart_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    chart = _load_bazi_chart(session, chart_id, username)
    return kline.generate_daily_kline(chart)


@router.get("/{chart_id}/report")
def get_yearly_report(
    chart_id: int,
    year: int | None = None,
    session: Session = Depends(get_session),
    username: str = Depends(require_user),
):
    chart = _load_bazi_chart(session, chart_id, username)
    y = year or datetime.now().year
    return kline.yearly_report(chart, y)


# ── 无API模式：导出提示词 / 导入AI结果 ─────────────────────

@router.get("/{chart_id}/prompt")
def get_kline_prompt(
    chart_id: int, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    """生成完整提示词（系统+用户消息），供用户复制到任意外部 AI 使用。"""
    chart = _load_bazi_chart(session, chart_id, username)
    timeline = kline.build_life_timeline(chart)
    prompt = get_prompt("kline_ai")
    payload = kline.build_kline_ai_payload(chart, timeline)
    full_text = (
        "【系统设定】\n" + prompt.body
        + "\n\n【用户消息】\n" + json.dumps(payload, ensure_ascii=False, indent=1)
    )
    return {
        "chart_id": chart_id,
        "prompt_version": prompt.version,
        "text": full_text,
        "expected_fields": ["summary", "chartPoints", "keyYears", "advice"],
        "note": "把全文复制给任意 AI（ChatGPT/Claude/Gemini 等），把返回的 JSON 粘贴到「导入结果」即可出AI深批K线。",
    }


class KlineImportBody(BaseModel):
    chart_id: int
    text: str  # AI 返回的原文（宽容解析）


@router.post("/import")
def import_kline_ai(
    body: KlineImportBody, session: Session = Depends(get_session), username: str = Depends(require_user)
):
    """无API模式导入：粘贴外部 AI 返回的 JSON → 同一套校验修复管线 → 存档。"""
    chart = _load_bazi_chart(session, body.chart_id, username)
    parsed = _lenient_json(body.text)
    if parsed is None or "chartPoints" not in parsed:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "无法解析出 JSON（需包含 chartPoints 字段）：请粘贴 AI 返回的完整 JSON")

    timeline = kline.build_life_timeline(chart)
    local = kline.generate_yearly(chart, timeline)
    merged = kline.merge_ai_points(local["points"], parsed.get("chartPoints") or [])
    if merged["mode"] == "fallback":
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"AI 返回的年份不足，未能采用；请确认 AI 按提示词逐年输出",
        )

    prompt = get_prompt("kline_ai")
    final = {
        "from_cache": False,
        "mode": "ai",
        "reading_id": None,
        "imported": True,
        "summary": str(parsed.get("summary") or local["note"])[:500],
        "points": merged["points"],
        "key_years": parsed.get("keyYears") or [],
        "advice": parsed.get("advice") or [],
        "policy_version": kline.KLINE_POLICY_VERSION,
        "prompt_version": prompt.version,
        "warnings": [f"外部导入结果（AI 覆盖 {merged['ai_count']} 年）"],
        **_summarize(merged["points"]),
        "dayun_periods": local["dayun_periods"],
    }
    reading = Reading(chart_id=chart.id, source=KLINE_READING_SOURCE, content=final)
    session.add(reading)
    session.commit()
    session.refresh(reading)
    final["reading_id"] = reading.id
    return final


def _lenient_json(text: str) -> dict | None:
    """宽容解析：剥 <think>/代码围栏/截取首尾大括号（与 ai_gateway._parse_json 同规则）。"""
    import re as _re

    t = _re.sub(r"<think>.*?</think>", "", text.strip(), flags=_re.DOTALL).strip()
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


# ── AI 深批 ────────────────────────────────────────

class KlineAiBody(BaseModel):
    chart_id: int
    force: bool = False  # True = 忽略已有存档重新深批


def _summarize(points: list[dict]) -> dict:
    scores = [p["score"] for p in points]
    by_score = sorted(points, key=lambda p: p["score"], reverse=True)
    return {
        "best_years": [{k: p[k] for k in ("age", "year", "ganZhi", "score", "reason")} for p in by_score[:3]],
        "worst_years": [{k: p[k] for k in ("age", "year", "ganZhi", "score", "reason")} for p in by_score[-3:][::-1]],
        "avg_score": round(sum(scores) / len(scores), 1) if scores else 0,
    }


def _run_kline_ai(chart_id: int, force: bool, emit, operator: str = "") -> dict:
    """AI 深批主管线（emit(stage, message) 上报进度）。自管会话，兼容流式响应。"""
    with Session(engine) as session:
        chart = session.get(Chart, chart_id)
        if chart is None:
            return {"__error__": ("not_found", "命盘不存在")}
        if chart.system != "bazi":
            return {"__error__": ("bad_request", "人生K线仅支持八字命盘")}
        try:
            access.assert_person(session, chart.person_id, operator)
        except Exception:  # noqa: BLE001
            return {"__error__": ("forbidden", "无权访问该命盘")}

        if not force:
            cached = _latest_kline_reading(session, chart_id)
            if cached:
                emit("cache", "已有 AI 深批存档，直接复用")
                return {"from_cache": True, "reading_id": cached.id, **cached.content}

        if not gw.ai_configured(session)["has_key"]:
            emit("fallback", "未配置 AI：当前展示本地评分结果")
            timeline = kline.build_life_timeline(chart)
            local = kline.generate_yearly(chart, timeline)
            return {
                "from_cache": False, "mode": "fallback", "reading_id": None,
                "warnings": ["未配置 AI：当前展示本地评分结果"],
                **local,
            }

        emit("skeleton", "正在生成流年数据…")
        timeline = kline.build_life_timeline(chart)
        local = kline.generate_yearly(chart, timeline)

        emit("ai_call", "AI 深批中（逐年评分，约 1-3 分钟）")
        payload = kline.build_kline_ai_payload(chart, timeline)
        prompt = get_prompt("kline_ai")
        result = gw.call_ai(
            session, mode="kline", system=prompt.body, user_payload=payload,
            chart_id=chart.id, max_tokens=16000, timeout=300,
        )
        if not result["ok"]:
            emit("fallback", f"AI 调用失败，当前展示本地评分结果：{result['error'][:80]}")
            return {"from_cache": False, "mode": "fallback", "reading_id": None,
                    "warnings": [result["error"][:200]], **local}

        emit("validate", "正在核对 AI 返回结果…")
        content = result["content"]
        merged = kline.merge_ai_points(local["points"], content.get("chartPoints") or [])

        warnings: list[str] = []
        if merged["mode"] == "fallback":
            warnings.append("AI 返回的年份覆盖不足，当前展示本地评分结果")
        elif merged["ai_count"] < len(local["points"]):
            warnings.append(f"AI 覆盖 {merged['ai_count']} 年，其余年份以本地评分补充")

        final = {
            "from_cache": False,
            "mode": merged["mode"],
            "reading_id": None,
            "summary": str(content.get("summary") or local["note"])[:500],
            "points": merged["points"],
            "key_years": content.get("keyYears") or [],
            "advice": content.get("advice") or [],
            "policy_version": kline.KLINE_POLICY_VERSION,
            "prompt_version": prompt.version,
            "warnings": warnings,
            **_summarize(merged["points"]),
            "dayun_periods": local["dayun_periods"],
        }

        if merged["mode"] == "ai":
            reading = Reading(chart_id=chart.id, source=KLINE_READING_SOURCE, content=final)
            session.add(reading)
            session.commit()
            session.refresh(reading)
            final["reading_id"] = reading.id
        return final


@router.post("/ai")
def kline_ai(
    body: KlineAiBody,
    stream: bool = True,
    username: str = Depends(require_user),
):
    """AI 深批K线。默认 SSE 流式（progress/complete/error 事件）；?stream=0 返回普通 JSON。"""
    if not stream:
        events: list[tuple[str, str]] = []

        def emit(stage: str, message: str) -> None:
            events.append((stage, message))

        final = _run_kline_ai(body.chart_id, body.force, emit, username)
        if "__error__" in final:
            code, message = final["__error__"]
            raise HTTPException(status.HTTP_404_NOT_FOUND if code == "not_found" else status.HTTP_400_BAD_REQUEST, message)
        return final

    def gen():
        import queue
        import threading

        q: queue.Queue = queue.Queue()
        DONE = object()

        def worker():
            def emit(stage: str, message: str) -> None:
                q.put(("progress", {"stage": stage, "message": message}))

            try:
                q.put(("__final__", _run_kline_ai(body.chart_id, body.force, emit, username)))
            except Exception as e:  # noqa: BLE001
                q.put(("__error__", {"code": "internal", "message": str(e)[:200]}))
            finally:
                q.put(DONE)

        threading.Thread(target=worker, daemon=True).start()
        while True:
            item = q.get()
            if item is DONE:
                break
            kind, data = item
            if kind == "__final__":
                if "__error__" in data:
                    code, message = data["__error__"]
                    yield _sse_event("error", {"code": code, "message": message})
                else:
                    yield _sse_event("complete", data)
            elif kind == "__error__":
                yield _sse_event("error", data)
            else:
                yield _sse_event(kind, data)

    return StreamingResponse(
        gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


def _sse_event(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


# ── 并行多Agent深批（渐进式） ─────────────────────────────

_PARALLEL_AGENTS = ("kline_past", "kline_future", "crypto", "summary")


def _call_with_retry(session, *, mode: str, system: str, user_payload: dict, chart_id: int, max_tokens: int, attempts: int = 3, backoff: float = 4.0) -> dict:
    """AI 调用 + 限流退避重试（供应商 429 时逐步等待重试）。"""
    import time as _time

    last = {"ok": False, "error": ""}
    for i in range(attempts):
        result = gw.call_ai(session, mode=mode, system=system, user_payload=user_payload,
                            chart_id=chart_id, max_tokens=max_tokens, timeout=300)
        if result["ok"]:
            return result
        last = result
        if i < attempts - 1:
            _time.sleep(backoff * (i + 1))  # 4s → 8s 退避
    return last


def _agent_task(chart_id: int, agent: str, emit, results: dict, lock, operator: str = "") -> None:
    """单 Agent 工作线程：独立会话调 AI（限流退避重试），完成即上报。"""
    import threading

    with Session(engine) as session:
        try:
            chart = session.get(Chart, chart_id)
            if chart is None:
                raise ValueError("命盘不存在")
            if operator:
                access.assert_person(session, chart.person_id, operator)
            now_year = datetime.now().year
            prompt = get_prompt("kline_ai")

            if agent in ("kline_past", "kline_future"):
                timeline_full = kline.build_life_timeline(chart)
                timeline = [t for t in timeline_full if (t["year"] < now_year if agent == "kline_past" else t["year"] >= now_year)]
                payload = kline.build_kline_ai_payload(chart, timeline)
                payload["任务"] = (
                    f"只输出骨架给出的 {timeline[0]['year']}–{timeline[-1]['year']} 年份段的 chartPoints"
                    f"（共{len(timeline)}年，一年一条），并给 summary。keyYears/advice 给空数组即可。"
                )
                result = _call_with_retry(session, mode=f"kline-{agent}", system=prompt.body,
                                          user_payload=payload, chart_id=chart_id, max_tokens=12000)
                if not result["ok"]:
                    raise RuntimeError(result["error"])
                with lock:
                    results[agent] = {"ok": True, "points": result["content"].get("chartPoints") or [],
                                      "summary": result["content"].get("summary", "")}
            elif agent == "crypto":
                payload = {
                    "说明": "Web3 运势解读（偏财星视角）。",
                    "四柱": chart.chart.get("四柱"),
                    "十神": chart.chart.get("十神"),
                    "本地确定性层": kline.crypto_fortune_local(chart),
                    "任务": "按系统协议输出。",
                }
                result = _call_with_retry(session, mode="crypto", system=get_prompt("crypto").body,
                                          user_payload=payload, chart_id=chart_id, max_tokens=3000)
                if not result["ok"]:
                    raise RuntimeError(result["error"])
                with lock:
                    results[agent] = {"ok": True, "content": result["content"]}
            else:  # summary
                timeline_full = kline.build_life_timeline(chart)
                payload = kline.build_kline_ai_payload(chart, timeline_full)
                payload["任务"] = "只输出 summary（整体走势总评）与 keyYears（5-10个）、advice（3-5条）；不需要 chartPoints，给空数组。"
                result = _call_with_retry(session, mode="kline-summary", system=prompt.body,
                                          user_payload=payload, chart_id=chart_id, max_tokens=3000)
                if not result["ok"]:
                    raise RuntimeError(result["error"])
                with lock:
                    results[agent] = {"ok": True, "summary": result["content"].get("summary", ""),
                                      "key_years": result["content"].get("keyYears") or [],
                                      "advice": result["content"].get("advice") or []}
            emit(agent, "done", f"Agent {agent} 完成")
        except Exception as e:  # noqa: BLE001
            with lock:
                results[agent] = {"ok": False, "error": str(e)[:200]}
            emit(agent, "error", f"Agent {agent} 失败：{str(e)[:80]}")


def _merge_parallel(local: dict, results: dict, imported: bool = False) -> dict:
    """合并各 Agent 结果：past+future 点并集走校验修复管线，summary/crypto 增强层。"""
    ai_points = []
    summaries = []
    for a in ("kline_past", "kline_future"):
        r = results.get(a)
        if r and r.get("ok"):
            ai_points += r.get("points") or []
            if r.get("summary"):
                summaries.append(str(r["summary"]))
    merged = kline.merge_ai_points(local["points"], ai_points)

    s = results.get("summary")
    summary_text = ""
    key_years, advice = [], []
    if s and s.get("ok"):
        summary_text = str(s.get("summary") or "")
        key_years = s.get("key_years") or []
        advice = s.get("advice") or []
    if not summary_text and summaries:
        summary_text = " / ".join(summaries)

    c = results.get("crypto")
    crypto_deep = c.get("content") if (c and c.get("ok")) else None

    warnings = []
    if merged["mode"] == "fallback":
        warnings.append("AI 返回的年份覆盖不足，当前展示本地评分结果")
    elif merged["ai_count"] < len(local["points"]):
        warnings.append(f"AI 覆盖 {merged['ai_count']} 年，其余年份以本地评分补充")
    if not (s and s.get("ok")):
        warnings.append("总评 Agent 未成功，总评退回本地口径")
    if not crypto_deep:
        warnings.append("Web3 深读未成功，仅展示本地确定性层")

    return {
        "from_cache": False,
        "mode": merged["mode"],
        "reading_id": None,
        "imported": imported,
        "agents": {a: (results.get(a) or {}).get("ok", False) for a in _PARALLEL_AGENTS},
        "summary": summary_text[:500] or local["note"],
        "points": merged["points"],
        "key_years": key_years,
        "advice": advice,
        "crypto_deep": crypto_deep,
        "policy_version": kline.KLINE_POLICY_VERSION,
        "prompt_version": get_prompt("kline_ai").version,
        "warnings": warnings,
        **_summarize(merged["points"]),
        "dayun_periods": local["dayun_periods"],
    }


class KlineParallelBody(BaseModel):
    chart_id: int
    force: bool = False


@router.post("/ai-parallel")
def kline_ai_parallel(body: KlineParallelBody, username: str = Depends(require_user)):
    """并行多Agent深批：past/future/crypto/summary 四路并发，逐Agent SSE 上报（agent_<name> 事件）。"""
    import queue
    import threading

    q: queue.Queue = queue.Queue()
    DONE = object()

    def worker():
        def emit(agent: str, kind: str, message: str):
            q.put(("progress", {"stage": f"agent_{agent}_{kind}", "message": message}))

        try:
            with Session(engine) as session:
                chart = session.get(Chart, body.chart_id)
                if chart is None:
                    q.put(("__error__", {"code": "not_found", "message": "命盘不存在"}))
                    return
                access.assert_person(session, chart.person_id, username)
                if not gw.ai_configured(session)["has_key"]:
                    local = kline.generate_yearly(chart, kline.build_life_timeline(chart))
                    q.put(("complete", {"from_cache": False, "mode": "fallback", "reading_id": None,
                                        "warnings": ["未配置 AI：当前展示本地评分结果"], **local}))
                    return
                if not body.force:
                    cached = _latest_kline_reading(session, body.chart_id)
                    if cached:
                        q.put(("progress", {"stage": "cache", "message": "已有存档，直接复用"}))
                        q.put(("complete", {"from_cache": True, "reading_id": cached.id, **cached.content}))
                        return
            q.put(("progress", {"stage": "parallel_start", "message": f"四路 AI 并行分析已启动…"}))
            results: dict = {}
            lock = threading.Lock()
            from concurrent.futures import ThreadPoolExecutor

            with ThreadPoolExecutor(max_workers=2) as pool:  # 供应商限流：最多2路并发
                futures = [pool.submit(_agent_task, body.chart_id, a, emit, results, lock, username) for a in _PARALLEL_AGENTS]
                for f in futures:
                    f.result()

            with Session(engine) as session:
                chart = session.get(Chart, body.chart_id)
                local = kline.generate_yearly(chart, kline.build_life_timeline(chart))
                final = _merge_parallel(local, results)
                if final["mode"] == "ai":
                    reading = Reading(chart_id=body.chart_id, source=KLINE_READING_SOURCE, content=final)
                    session.add(reading)
                    session.commit()
                    session.refresh(reading)
                    final["reading_id"] = reading.id
                q.put(("complete", final))
        except Exception as e:  # noqa: BLE001
            q.put(("__error__", {"code": "internal", "message": str(e)[:200]}))
        finally:
            q.put(DONE)

    threading.Thread(target=worker, daemon=True).start()

    def gen():
        while True:
            item = q.get()
            if item is DONE:
                break
            kind, data = item
            if kind == "__error__":
                yield _sse_event("error", data)
            elif kind == "complete":
                yield _sse_event("complete", data)
            else:
                yield _sse_event(kind, data)

    return StreamingResponse(
        gen(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
