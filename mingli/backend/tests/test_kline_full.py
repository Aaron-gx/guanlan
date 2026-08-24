# -*- coding: utf-8 -*-
"""补全功能检测：日K线 / 今日衍生 / 年度报告 / Web3本地层 / 无API模式 / 并行SSE / 名人AI。"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.engines.bazi.bazi_engine import paipan  # noqa: E402
from app.services import kline  # noqa: E402


def _chart_row():
    pan = paipan(1990, 5, 15, 10, 1)

    class CR:
        chart = pan
        input_raw = {"year": 1990, "gender": "male"}
        input_normalized = {"true_solar_year": 1990}
        engine_version = "v1.8-vendor"

    return CR()


# ── 日K线（61天） ─────────────────────────────────────

def test_daily_kline_shape():
    d = kline.generate_daily_kline(_chart_row(), days=61)
    assert len(d["points"]) == 61
    # 与 KLinePoint 契约对齐：year/month 必填（前端蜡烛 key 依赖）
    assert all(isinstance(p["year"], int) and isinstance(p["month"], int) for p in d["points"])
    assert all(p["label"] for p in d["points"])
    mid = d["points"][30]
    assert mid["date"].endswith(mid["label"].replace("-", "-")) or len(mid["date"]) == 10
    assert all(p["low"] <= min(p["open"], p["close"]) and max(p["open"], p["close"]) <= p["high"] for p in d["points"])
    assert all(20 <= p["score"] <= 90 for p in d["points"])
    assert all(p["quality"] in ("大吉", "吉", "平", "小凶", "大凶") for p in d["points"])
    assert len(d["best_days"]) == 3 and len(d["worst_days"]) == 3


def test_daily_kline_deterministic():
    a = kline.generate_daily_kline(_chart_row())
    b = kline.generate_daily_kline(_chart_row())
    assert json.dumps(a, ensure_ascii=False) == json.dumps(b, ensure_ascii=False)


# ── 今日衍生 ────────────────────────────────────────

def test_daily_derivations():
    fs = kline.daily_fortune_score(_chart_row())
    assert 1 <= len(fs["lucky_numbers"]) <= 5
    assert all(0 < n <= 99 for n in fs["lucky_numbers"])
    assert len(fs["lucky_colors"]) == 3
    assert 1 <= len(fs["auspicious_hours"]) <= 3
    assert "时" in fs["auspicious_hours"][0]
    assert len(fs["advice"]) == 3
    # 庚金日主：幸运色为金系（白/金/银）、幸运数为金系（4/9/18/22/31）
    assert fs["lucky_colors"][0] == "白"
    assert 4 in fs["lucky_numbers"] and 9 in fs["lucky_numbers"]


# ── 年度报告 ────────────────────────────────────────

def test_yearly_report_shape():
    r = kline.yearly_report(_chart_row(), 2026)
    assert r["year"] == 2026
    assert len(r["months"]) == 12
    assert all(25 <= m["score"] <= 90 for m in r["months"])
    assert r["favorable_months"] and all(1 <= m <= 12 for m in r["favorable_months"])
    assert all("sector" in o and "potential" in o for o in r["opportunities"])
    assert all(o["year"] >= 2026 for o in r["opportunities"])
    for c in r["crisis_times"]:
        assert c["end_year"] >= c["start_year"] and c["mitigation"]
        assert c["severity"] in ("高", "中")


def test_yearly_report_zodiac():
    """2026 丙午年（马）：三合寅戌、六合未 → 虎/狗/羊；冲子（鼠）。"""
    z = kline._zodiac_compat("午")
    assert z["year_zodiac"] == "马"
    names = "".join(z["favorable"])
    assert "虎" in names and "狗" in names and "羊" in names
    assert "鼠" in "".join(z["challenging"])


def test_yearly_report_deterministic():
    a = kline.yearly_report(_chart_row(), 2026)
    b = kline.yearly_report(_chart_row(), 2026)
    assert json.dumps(a, ensure_ascii=False) == json.dumps(b, ensure_ascii=False)


# ── Web3 本地层 ──────────────────────────────────────

def test_crypto_local():
    c = kline.crypto_fortune_local(_chart_row())
    # 庚金日主克木 → 偏财五行为木；标准盘（庚午/辛巳/庚辰/辛巳）无木 → 弱
    assert c["wealth_element"] == "木"
    assert c["wealth_strength"] == "弱"
    assert c["trade_style"] == "纪律波段型"  # 庚金 → 纪律波段
    assert 1 <= len(c["rich_years"]) <= 3
    assert all(2026 <= y["year"] <= 2046 for y in c["rich_years"])  # 未来20年窗口
    assert "投资建议" in c["note"] or "投资建议" in c["disclaimer"]


def test_crypto_local_deterministic():
    a = kline.crypto_fortune_local(_chart_row())
    b = kline.crypto_fortune_local(_chart_row())
    assert json.dumps(a, ensure_ascii=False) == json.dumps(b, ensure_ascii=False)


# ── API：无API模式 / 扩展数据 ──────────────────────────

def test_prompt_endpoint(client, bazi_chart_id):
    r = client.get(f"/api/kline/{bazi_chart_id}/prompt")
    assert r.status_code == 200
    data = r.json()
    assert "chartPoints" in data["text"]
    assert "流年骨架" in data["text"]
    assert data["prompt_version"] >= 1


def test_import_endpoint_roundtrip(client, bazi_chart_id):
    """粘贴伪造的完整 AI JSON → 校验修复 → 存档可复用。"""
    local = client.get(f"/api/kline/{bazi_chart_id}").json()
    fake = json.dumps({
        "summary": "测试导入总评",
        "chartPoints": [
            {"year": p["year"], "score": 88 if i % 2 == 0 else 35, "reason": f"导入测试{i}"}
            for i, p in enumerate(local["yearly"]["points"])
        ],
        "keyYears": [{"year": 2030, "age": 41, "type": "peak", "reason": "测试"}],
        "advice": ["测试建议"],
    }, ensure_ascii=False)
    r = client.post("/api/kline/import", json={"chart_id": bazi_chart_id, "text": "```json\n" + fake + "\n```"})
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["mode"] == "ai" and data["imported"] is True
    assert data["summary"] == "测试导入总评"
    assert all(p["close"] == p["score"] for p in data["points"])  # OHLC 已重导

    # 已存档 → GET 复用
    r2 = client.get(f"/api/kline/{bazi_chart_id}")
    assert r2.json()["ai_reading"] is not None


def test_import_endpoint_rejects_garbage(client, bazi_chart_id):
    r = client.post("/api/kline/import", json={"chart_id": bazi_chart_id, "text": "这不是JSON"})
    assert r.status_code == 400
    too_few = json.dumps({"chartPoints": [{"year": 1990, "score": 60, "reason": "x"}]})
    r2 = client.post("/api/kline/import", json={"chart_id": bazi_chart_id, "text": too_few})
    assert r2.status_code == 400


def test_daily_kline_and_report_endpoints(client, bazi_chart_id):
    r = client.get(f"/api/kline/{bazi_chart_id}/daily")
    assert r.status_code == 200 and len(r.json()["points"]) == 61
    r2 = client.get(f"/api/kline/{bazi_chart_id}/report?year=2027")
    assert r2.status_code == 200 and r2.json()["year"] == 2027
    # GET 主端点含 Web3 本地层与今日衍生
    main = client.get(f"/api/kline/{bazi_chart_id}").json()
    assert "crypto_local" in main and main["crypto_local"]["trade_style"]
    assert "lucky_numbers" in main["daily_score"]


def test_parallel_sse_fallback(client, bazi_chart_id):
    """未配置 AI：并行通道优雅回退本地（SSE complete）。"""
    # 先清掉先前统一模式/导入留下的存档，走真分支
    with client.stream("POST", "/api/kline/ai-parallel", json={"chart_id": bazi_chart_id, "force": True}) as resp:
        assert resp.status_code == 200
        raw = b"".join(resp.iter_bytes()).decode("utf-8")
    assert "event: complete" in raw
    assert '"mode": "fallback"' in raw or '"mode":"fallback"' in raw


def test_celebrity_analyze_needs_ai(client):
    cases = client.get("/api/cases").json()["cases"]
    cid = cases[0]["id"]
    r = client.post(f"/api/cases/{cid}/analyze", json={"force": True})
    assert r.status_code == 400  # 未配置 AI
    assert "未配置" in r.json()["detail"]


# ── 六项补全：月度主题/关键日期 + 搜索 ────────────────────

def test_monthly_theme_and_key_dates(client, bazi_chart_id):
    main = client.get(f"/api/kline/{bazi_chart_id}").json()
    m = main["monthly"]
    assert all(p.get("theme") for p in m["points"])
    assert all(p["theme"] in ("势如破竹", "稳步上行", "平稳蓄势", "低位调整", "蛰伏守成") for p in m["points"])
    cm = m["current_month"]
    assert cm["theme"] and len(cm["key_dates"]) == 4  # 旺日2 + 弱日2
    assert all(k["event"].startswith(("旺日", "弱日")) for k in cm["key_dates"])
    days = [k["day"] for k in cm["key_dates"]]
    assert len(set(days)) == 4


def test_search_endpoint(client, bazi_chart_id):
    r = client.get("/api/search?q=测试")
    assert r.status_code == 200
    data = r.json()
    assert any(p["name"] == "测试甲" for p in data["persons"])
    r2 = client.get("/api/search?q=科比")
    assert any(c["slug"] if "slug" in c else c["name"] for c in r2.json()["cases"]) or len(r2.json()["cases"]) >= 1
    r3 = client.get("/api/search?q=")
    assert r3.status_code == 200 and r3.json()["persons"] == []
