"""时间标准化边界测试（P0 验收 P0a）。

断言值来源：深圳 114.1°E 经度均差 = (114.1-120)*4 = -23.6 分钟；
1990-05-15 的均时差（NOAA 公式）= +3.8 分钟；合计 -19.8 分钟（已人工核算）。
2023 年有闰二月（农历闰二月十五 = 公历 2023-04-05）。
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.services.time_norm import NormalizeInput, normalize  # noqa: E402


def test_solar_basic():
    r = normalize(NormalizeInput(calendar_type="solar", year=1990, month=5, day=15, hour=10))
    assert r["input_datetime"].startswith("1990-05-15T10:00")
    assert r["hour_branch"] == "巳"
    assert r["crossed_date_boundary"] is False
    # 无经度 → 警告 + 不校正
    assert any("真太阳时" in w for w in r["warnings"])
    assert r["correction_minutes"] == 0.0


def test_true_solar_shenzhen():
    r = normalize(
        NormalizeInput(calendar_type="solar", year=1990, month=5, day=15, hour=10, longitude=114.1)
    )
    assert r["longitude_correction_minutes"] == -23.6
    assert r["equation_of_time_minutes"] == 3.8
    assert r["correction_minutes"] == -19.8
    assert r["true_solar_hour"] == 9
    assert r["hour_branch"] == "巳"  # 9:40 仍在巳时


def test_cross_date_boundary():
    # 0:10 出生在东经 105°（-60 分钟经度校正，元旦均时差约 -3 分钟）→ 前一日 23:0x，跨日警告
    r = normalize(
        NormalizeInput(calendar_type="solar", year=2000, month=1, day=1, hour=0, minute=10, longitude=105.0)
    )
    assert r["crossed_date_boundary"] is True
    assert r["true_solar_hour"] == 23
    assert r["hour_branch"] == "子"
    assert any("跨日" in w for w in r["warnings"])


def test_lunar_leap_month_valid():
    r = normalize(
        NormalizeInput(calendar_type="lunar", year=2023, month=2, day=15, hour=10, is_leap_month=True)
    )
    assert r["input_datetime"].startswith("2023-04-05")
    assert not any("闰" in w for w in r["warnings"])


def test_lunar_leap_month_invalid():
    # 2023 没有闰三月 → 警告 + 按普通三月算
    r = normalize(
        NormalizeInput(calendar_type="lunar", year=2023, month=3, day=1, hour=10, is_leap_month=True)
    )
    assert any("不存在闰3月" in w or "不存在闰三月" in w for w in r["warnings"])


def test_lunar_regular_month_with_leap_counterpart():
    # 2023 普通二月（有闰二月存在）→ 提示确认
    r = normalize(
        NormalizeInput(calendar_type="lunar", year=2023, month=2, day=1, hour=10, is_leap_month=False)
    )
    assert any("闰" in w for w in r["warnings"])
