"""P1~P4 新体系的确定性测试。"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.services import fengshui as fs  # noqa: E402
from app.services import liuyao, medical  # noqa: E402


def test_liuyao_coins():
    g = liuyao.qigua(method="coins", question="测试事业")
    assert g["本卦"] in set(liuyao.SIXTY_FOUR.values())
    assert len(g["六爻"]) == 6
    assert "纳甲" in g["note"]


def test_liuyao_numbers_reproducible():
    a = liuyao.qigua(method="numbers", question="合作", numbers=[7, 3])
    b = liuyao.qigua(method="numbers", question="合作", numbers=[7, 3])
    assert a["本卦"] == b["本卦"] and a["动爻"] == b["动爻"]
    # 数字起卦：7%8=7→艮? 上卦艮 下卦3→离 → 山火贲
    assert a["本卦"] == "山火贲"


def test_liuyao_time_reproducible():
    a = liuyao.qigua(method="time", question="x")
    b = liuyao.qigua(method="time", question="x")
    assert a["本卦"] == b["本卦"]


def test_wuyun_liuqi_2024():
    r = medical.wuyun_liuqi(2024)  # 甲辰年
    assert r["ganzhi"] == "甲辰"
    assert r["中运"] == "土运太过"
    assert r["司天"] == "太阳寒水" and r["在泉"] == "太阴湿土"


def test_wuyun_liuqi_1990():
    r = medical.wuyun_liuqi(1990)  # 庚午年
    assert r["ganzhi"] == "庚午"
    assert r["中运"] == "金运太过"
    assert r["司天"] == "少阴君火"


def test_ziwoo():
    r = medical.ziwoo_liuzhu(hour=11)
    assert r["now"][1] == "手少阴心经"  # 午时当令心经
    assert len(r["table"]) == 12


def test_feixing_period():
    assert fs.current_period(2024) == 9  # 2024 入九运
    assert fs.current_period(2023) == 8
    assert fs.current_period(2004) == 8


def test_feixing_basic():
    r = fs.xuanxuang_feixing(2026, "子", "午")
    assert "九运" in r["period"]
    assert len(r["山星盘"]) == 9 and len(r["向星盘"]) == 9
    # 中宫星必在 1..9
    assert 1 <= r["山星盘"]["中"] <= 9


def test_luantou():
    samples = [
        {"lat": 30.01, "lng": 120.00, "elevation": 50},
        {"lat": 30.09, "lng": 120.01, "elevation": 120},
        {"lat": 30.05, "lng": 120.08, "elevation": 60},
        {"lat": 30.08, "lng": 120.09, "elevation": 110},
    ]
    r = fs.luantou_analysis(samples)
    assert r["relief"] == 70
    assert "背高面低" in r["form"]
    assert r["confidence"] == "coarse-filter"
