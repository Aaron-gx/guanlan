# -*- coding: utf-8 -*-
"""K线 / 案例库 API 集成检测（临时库 + TestClient + 登录态）。"""
from __future__ import annotations


def test_get_local_kline(client, bazi_chart_id):
    r = client.get(f"/api/kline/{bazi_chart_id}")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["chart_id"] == bazi_chart_id
    assert data["four_pillars"]["日"] == "庚辰"
    pts = data["yearly"]["points"]
    assert len(pts) == 100
    assert all("open" in p and "score" in p and "reason" in p for p in pts)
    assert len(data["monthly"]["points"]) == 36
    assert 1 <= data["daily_score"]["overall_score"] <= 100
    assert data["ai_reading"] is None  # 尚未深批


def test_kline_requires_auth(client):
    client.post("/api/auth/logout")
    r = client.get("/api/kline/999999")
    assert r.status_code == 401
    client.post("/api/auth/login", json={"username": "master", "password": "admin"})


def test_kline_404_and_non_bazi(client):
    assert client.get("/api/kline/999999").status_code == 404


def test_kline_ai_stream0_fallback_without_ai(client, bazi_chart_id):
    """未配置 AI：普通 JSON 通道优雅回退本地，不 5xx。"""
    r = client.post(f"/api/kline/ai?stream=0", json={"chart_id": bazi_chart_id})
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["mode"] == "fallback"
    assert len(data["points"]) == 100
    assert any("未配置 AI" in w for w in data["warnings"])


def test_kline_ai_sse_events(client, bazi_chart_id):
    """SSE 通道：progress/complete 事件序列完整、UTF-8 不转义。"""
    with client.stream(
        "POST", "/api/kline/ai", json={"chart_id": bazi_chart_id}
    ) as resp:
        assert resp.status_code == 200
        assert resp.headers["content-type"].startswith("text/event-stream")
        raw = b"".join(resp.iter_bytes()).decode("utf-8")
    assert "event: progress" in raw
    assert "event: complete" in raw
    assert '"mode": "fallback"' in raw or '"mode":"fallback"' in raw
    assert "未配置 AI" in raw


def test_cases_seeded(client):
    r = client.get("/api/cases")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["total"] >= 20
    assert data["categories"]
    kobe = [c for c in data["cases"] if c["slug"] == "kobe_bryant"]
    assert kobe and kobe[0]["four_pillars"]  # 排盘已存档
    assert kobe[0]["day_master"]


def test_case_detail(client):
    cases = client.get("/api/cases").json()["cases"]
    cid = cases[0]["id"]
    r = client.get(f"/api/cases/{cid}")
    assert r.status_code == 200
    assert "kline_summary" in r.json()
    assert client.get("/api/cases/999999").status_code == 404


def test_similar_cases(client, bazi_chart_id):
    r = client.get(f"/api/cases/similar/{bazi_chart_id}")
    assert r.status_code == 200, r.text
    data = r.json()
    assert 0 < len(data["matches"]) <= 10
    scores = [m["similarity"]["match_points"] for m in data["matches"]]
    assert scores == sorted(scores, reverse=True)  # 降序
    assert all(0 <= s <= 100 for s in scores)
    assert data["my_pillars"]["日"] == "庚辰"


def test_daily_overview_includes_score(client, bazi_chart_id):
    """今日速览向后兼容：新增 fortune_score 键。"""
    chart = client.get(f"/api/chart/{bazi_chart_id}").json()
    person_id = chart["person_id"]
    r = client.get(f"/api/daily/{person_id}")
    assert r.status_code == 200, r.text
    data = r.json()
    assert "fortune_score" in data
    assert 1 <= data["fortune_score"]["overall_score"] <= 100


def test_similar_requires_bazi(client):
    """相似度端点对不存在的盘返回 404。"""
    assert client.get("/api/cases/similar/999999").status_code == 404
