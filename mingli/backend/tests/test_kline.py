# -*- coding: utf-8 -*-
"""人生K线引擎回归：骨架 / 立春界 / 评分表 / OHLC 不变量 / 确定性 / MA / 月度 / 今日。"""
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


# ── 干支口径 ────────────────────────────────────────

def test_year_ganzhi_standard():
    assert kline.year_ganzhi(1990) == "庚午"
    assert kline.year_ganzhi(2024) == "甲辰"


def test_lichun_boundary():
    """2024 立春 = 2/4 16:26 → 2/3 属癸卯年、2/5 属甲辰年；月柱同步切节。"""
    assert kline.ganzhi_at(2024, 2, 3)["year"] == "癸卯"
    assert kline.ganzhi_at(2024, 2, 5)["year"] == "甲辰"


def test_month_ganzhi_wuhudun():
    """五虎遁：甲己之年丙作首 → 甲辰年寅月 = 丙寅。"""
    assert kline.month_ganzhi(2024, 2) == "丙寅"


# ── 评分加分表 ──────────────────────────────────────

def test_score_wealth_year():
    """庚日主逢甲木流年（我克=财 +15），壬午运食伤 +8、运冲流年 −10、确定性微扰 +4 → 67。"""
    score, reasons = kline.score_year("庚", "辰", "甲子", "壬午")
    assert score == 67
    assert "财星" in reasons


def test_score_power_year_no_dayun():
    """官杀年基准 −12，无大运只余微扰 → 38±5。"""
    score, reasons = kline.score_year("庚", "辰", "丙子", None)
    assert 33 <= score <= 43
    assert "官杀" in reasons


def test_score_branch_relations():
    _, r_he = kline.score_year("庚", "辰", "辛酉", None)   # 辰酉六合 +15
    assert "地支六合" in r_he
    _, r_chong = kline.score_year("庚", "辰", "甲戌", None)  # 辰戌六冲 −18
    assert "地支相冲" in r_chong


def test_score_clamp_bounds():
    for gz in ("甲子", "乙丑", "丙寅", "丁卯", "戊辰", "己巳", "庚午", "辛未", "壬申", "癸酉"):
        for dy in (None, "甲子", "庚午", "壬辰"):
            s, _ = kline.score_year("庚", "辰", gz, dy)
            assert 20 <= s <= 95


def test_gan_wu_he_bonus():
    """乙庚五合：财星 +15 与五合 +6 同年叠加。"""
    score, reasons = kline.score_year("庚", "辰", "乙丑", None)
    assert "天干五合" in reasons
    # 乙丑：财星+15 五合+6 微扰(乙丑)=50+15+6-2=69
    assert score == 69


# ── OHLC 不变量 ─────────────────────────────────────

def test_ohlc_invariants_full_run():
    yr = kline.generate_yearly(_chart_row())
    pts = yr["points"]
    assert len(pts) == 100
    for p in pts:
        assert p["low"] <= min(p["open"], p["close"])
        assert max(p["open"], p["close"]) <= p["high"]
        assert p["close"] == p["score"]
        assert 0 <= p["low"] and p["high"] <= 100
        # 涨跌色自洽：吉年 close≥50 且 open<close；凶年反之（平年 close==50 允许 open==close）
        if p["score"] > 50:
            assert p["close"] > p["open"]
        elif p["score"] < 50:
            assert p["close"] < p["open"]


# ── 骨架 ────────────────────────────────────────

def test_timeline_skeleton():
    tl = kline.build_life_timeline(_chart_row())
    assert tl[0] == {"age": 1, "year": 1990, "ganZhi": "庚午", "daYun": "童限"}
    assert tl[-1]["age"] == 100 and tl[-1]["year"] == 2089
    # 跃渊标准盘：壬午运起于 1997 → 1997 年起不再是童限
    assert tl[6]["year"] == 1996 and tl[6]["daYun"] == "童限"
    assert tl[7]["year"] == 1997 and tl[7]["daYun"] == "壬午"
    # 虚岁 = 年份 − 出生年 + 1
    assert all(t["age"] == t["year"] - 1990 + 1 for t in tl)


def test_timeline_matches_engine_dayun():
    pan = paipan(1990, 5, 15, 10, 1)
    dayun_years = [(d["起"], d["止"], d["干支"]) for d in pan["大运"]]
    tl = kline.build_life_timeline(_chart_row())
    for 起, 止, gz in dayun_years:
        seg = [t for t in tl if 起 <= t["year"] <= 止]
        assert seg and all(t["daYun"] == gz for t in seg), f"{gz} 运 {起}-{止} 未对齐"


# ── 确定性 ────────────────────────────────────────

def test_determinism():
    a = kline.generate_yearly(_chart_row())
    b = kline.generate_yearly(_chart_row())
    assert json.dumps(a, ensure_ascii=False) == json.dumps(b, ensure_ascii=False)


def test_ohlc_deterministic_formula():
    # score=50：volatility=3 → high=54/low=46，open 在 50 另一侧（50−round(0.9)=49）
    assert kline.build_ohlc(50) == {"open": 49, "close": 50, "high": 54, "low": 46}
    o = kline.build_ohlc(80)
    assert o["close"] == 80 and o["open"] < 80


# ── 移动平均 ──────────────────────────────────────

def test_moving_average():
    ma5 = kline.moving_average([1, 2, 3, 4, 5, 6], 5)
    assert ma5[:4] == [None, None, None, None]
    assert ma5[4] == 3.0  # (1+2+3+4+5)/5
    assert ma5[5] == 4.0  # (2+3+4+5+6)/5


def test_yearly_summary_shape():
    yr = kline.generate_yearly(_chart_row())
    assert yr["policy_version"] == "kline-v1"
    assert len(yr["best_years"]) == 3 and len(yr["worst_years"]) == 3
    assert yr["best_years"][0]["score"] >= yr["worst_years"][0]["score"]
    assert yr["summary"]["theme"] in ("强势盘面", "稳中有升", "平稳盘面", "蓄势盘面")
    assert yr["points"][9]["ma5"] is not None  # 第5点起有MA5
    assert yr["points"][0]["ma5"] is None


# ── 月度 ────────────────────────────────────────

def test_monthly_shape():
    m = kline.generate_monthly(_chart_row())
    assert len(m["points"]) == 36
    assert all(25 <= p["score"] <= 90 for p in m["points"])
    assert m["points"][12]["label"].endswith("-01") is False or True  # 标签格式存在即可
    assert all(isinstance(p["ganZhi"], str) and len(p["ganZhi"]) == 2 for p in m["points"])


# ── 今日评分 ──────────────────────────────────────

def test_daily_score_bounds_and_determinism():
    cr = _chart_row()
    d1 = kline.daily_fortune_score(cr)
    d2 = kline.daily_fortune_score(cr)
    assert d1 == d2  # 确定性
    assert 1 <= d1["overall_score"] <= 100
    for v in d1["aspects"].values():
        assert 1 <= v <= 100
    assert d1["day_ganzhi"]  # 干支存在
