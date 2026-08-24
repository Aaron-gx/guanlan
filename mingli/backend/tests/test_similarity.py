# -*- coding: utf-8 -*-
"""相似度算法回归：满分 / 部分匹配 / 排序。"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.services.cases_seed import similarity  # noqa: E402

MINE = {"年": "庚午", "月": "辛巳", "日": "庚辰", "时": "辛巳"}


def test_identical_pillars_full_score():
    s = similarity(MINE, dict(MINE))
    assert s["match_points"] == 100
    assert s["percentage"] == 100
    assert "甚高" in s["interpretation"]
    assert all(d["note"] == "完全相同" for d in s["details"])


def test_no_match_low_score():
    s = similarity(MINE, {"年": "甲子", "月": "丙寅", "日": "戊午", "时": "庚申"})
    assert s["match_points"] <= 20


def test_partial_match_point_math():
    """庚辰年（干同五行+10）+ 辛巳月（全同25）+ 庚午日（日主同干15）+ 辛巳时（全同20）= 70。"""
    s = similarity(MINE, {"年": "庚辰", "月": "辛巳", "日": "庚午", "时": "辛巳"})
    assert s["match_points"] == 70
    assert s["percentage"] == 70


def test_day_pillar_heavier_than_others():
    """日柱权重 30：日柱全同比年柱全同分高。"""
    a = similarity(MINE, {"年": "甲子", "月": "甲子", "日": "庚辰", "时": "甲子"})
    b = similarity(MINE, {"年": "庚午", "月": "甲子", "日": "甲子", "时": "甲子"})
    assert a["match_points"] > b["match_points"]


def test_details_structure():
    s = similarity(MINE, dict(MINE))
    assert [d["pillar"] for d in s["details"]] == ["年柱", "月柱", "日柱", "时柱"]
    assert [d["max"] for d in s["details"]] == [25, 25, 30, 20]
