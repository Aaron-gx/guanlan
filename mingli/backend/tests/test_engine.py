"""确定性回归测试（P0 验收 P0b：引擎输出与跃渊标准命例逐字对照）。

断言值来源：
- 1990-05-15 10:00 男：跃渊 README「方式二」示例四柱 庚午 辛巳 庚辰 辛巳；
- 2005-05-29 08:00 男：跃渊 bazi_engine.py 自测用例。
任何使这些断言失败的改动都是引擎回归，禁止合入。
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.engines.bazi import bazi_engine, mingli_rules  # noqa: E402


def test_paipan_1990_standard():
    pan = bazi_engine.paipan(1990, 5, 15, 10, 1)
    assert list(pan["四柱"].values()) == ["庚午", "辛巳", "庚辰", "辛巳"]
    # 大运顺排（阳年男命顺行），首步壬午
    assert pan["大运"][0]["干支"] == "壬午"
    assert pan["大运"][0]["起"] == 1997
    assert pan["大运"][1]["干支"] == "癸未"


def test_paipan_2005_standard():
    pan = bazi_engine.paipan(2005, 5, 29, 8, 1)
    assert list(pan["四柱"].values()) == ["乙酉", "辛巳", "癸丑", "丙辰"]
    assert pan["起运"]["年"] == 7
    assert pan["大运"][0]["干支"] == "庚辰"


def test_shengke_hard_rules():
    # 金 vs 火：是「火克金」，绝不是「金克火」——引擎的核心防线
    assert bazi_engine.sheng_ke("金", "火") == "b克a"
    assert bazi_engine.sheng_ke("木", "火") == "a生b"
    assert bazi_engine.sheng_ke("水", "火") == "a克b"


def test_tiaohou_table():
    assert mingli_rules.tiao_hou_yongshen("甲", "寅")[:2] == ["丙", "癸"]
    assert isinstance(mingli_rules.tiao_hou_yongshen("癸", "子"), list)


def test_wangshuai_and_ge():
    w = mingli_rules.analyze_wangshuai(1990, 5, 15, 10, 1)
    assert w["日主"] == "庚"
    assert w["月支"] == "巳"
    assert set(w) >= {"得令", "得地", "得生", "得助"}
    g = mingli_rules.ding_ge(1990, 5, 15, 10, 1)
    assert g["格局"]  # 有格名即可（值随口径，宽断言防脆弱）
