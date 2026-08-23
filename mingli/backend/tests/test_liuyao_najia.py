"""六爻纳甲装卦回归（京房纳甲标准口径）。

断言依据：纳甲干支表、京房八宫世应、六亲生克、六兽起排、伏神借宫、旬空月破
均为传世确定规则（《卜筮正宗》《增删卜易》通行口径）。任何使断言失败的改动都是回归。
"""
from __future__ import annotations

import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.services import liuyao  # noqa: E402


def _ben(bits, moving=None, day_gan="戊", day_zhi="辰", month_zhi="申", xunkong="戌亥"):
    z = liuyao.zhuanggua(list(bits), moving or [], day_gan, day_zhi, month_zhi, xunkong)
    return z["本卦"]["六爻"], z


# ── 纳甲干支 ──────────────────────────────────────────────

def test_najia_qian():
    lines, _ = _ben([1, 1, 1, 1, 1, 1])
    assert [(ln["干支"], ln["五行"]) for ln in lines] == [
        ("甲子", "水"), ("甲寅", "木"), ("甲辰", "土"),
        ("壬午", "火"), ("壬申", "金"), ("壬戌", "土"),
    ]


def test_najia_kun():
    lines, _ = _ben([0, 0, 0, 0, 0, 0])
    assert [ln["干支"] for ln in lines] == ["乙未", "乙巳", "乙卯", "癸丑", "癸亥", "癸酉"]


def test_najia_li_kan():
    _, z_li = _ben([1, 0, 1, 1, 0, 1])
    assert [ln["干支"] for ln in z_li["本卦"]["六爻"]] == ["己卯", "己丑", "己亥", "己酉", "己未", "己巳"]
    _, z_kan = _ben([0, 1, 0, 0, 1, 0])
    assert [ln["干支"] for ln in z_kan["本卦"]["六爻"]] == ["戊寅", "戊辰", "戊午", "戊申", "戊戌", "戊子"]


# ── 八宫与世应 ──────────────────────────────────────────────

def test_palace_table_covers_64():
    table = liuyao._palace_table()
    assert len(table) == 64  # 不重不漏
    names = {liuyao._hexagram_name(list(b)) for b in table}
    assert len(names) == 64


def test_palace_gong_shi():
    cases = {
        (1, 1, 1, 1, 1, 1): ("乾", 6, "本宫卦"),  # 乾为天
        (0, 1, 1, 1, 1, 1): ("乾", 1, "一世卦"),  # 天风姤
        (0, 0, 0, 1, 1, 1): ("乾", 3, "三世卦"),  # 天地否
        (0, 0, 0, 1, 0, 1): ("乾", 4, "游魂卦"),  # 火地晋
        (1, 1, 1, 1, 0, 1): ("乾", 3, "归魂卦"),  # 火天大有
        (1, 0, 1, 1, 1, 0): ("坎", 4, "四世卦"),  # 泽火革
        (1, 1, 1, 0, 0, 1): ("艮", 2, "二世卦"),  # 山天大畜
        (1, 1, 1, 0, 0, 0): ("坤", 3, "三世卦"),  # 地天泰
        (1, 1, 0, 1, 0, 0): ("兑", 3, "归魂卦"),  # 雷泽归妹
        (0, 1, 0, 0, 0, 0): ("坎", 3, "归魂卦"),  # 地水师
    }
    for bits, expect in cases.items():
        assert liuyao._palace_table()[bits] == expect, f"{bits} 期望 {expect}"


def test_shiying_position():
    lines, _ = _ben([1, 1, 1, 1, 1, 1])  # 乾为天：世上爻应三爻
    assert lines[5]["世应"] == "世" and lines[2]["世应"] == "应"
    assert all(ln["世应"] == "" for i, ln in enumerate(lines) if i not in (2, 5))
    lines, _ = _ben([0, 1, 1, 1, 1, 1])  # 天风姤：世初爻应四爻
    assert lines[0]["世应"] == "世" and lines[3]["世应"] == "应"


# ── 六亲与伏神 ──────────────────────────────────────────────

def test_liuqin_qian():
    # 乾宫金：子水子孙 寅木妻财 辰土父母 午火官鬼 申金兄弟 戌土父母
    lines, _ = _ben([1, 1, 1, 1, 1, 1])
    assert [ln["六亲"] for ln in lines] == ["子孙", "妻财", "父母", "官鬼", "兄弟", "父母"]
    assert all(ln["伏神"] is None for ln in lines)  # 纯卦六亲俱全无伏神


def test_liuqin_fushen_ge():
    # 泽火革：坎宫四世卦，世四爻应初爻；缺妻财（火）→ 坎宫首卦三爻戊午火伏于三爻下
    lines, z = _ben([1, 0, 1, 1, 1, 0])
    assert z["本卦"]["卦名"] == "泽火革"
    assert z["本卦"]["卦宫"] == "坎宫（水）"
    assert z["本卦"]["世"] == "四爻" and z["本卦"]["应"] == "初爻"
    assert [ln["六亲"] for ln in lines] == ["子孙", "官鬼", "兄弟", "兄弟", "父母", "官鬼"]
    assert lines[2]["伏神"] == {"干支": "戊午", "五行": "火", "六亲": "妻财"}


# ── 六兽 ───────────────────────────────────────────────────

def test_beasts_by_day_gan():
    lines, _ = _ben([1, 1, 1, 1, 1, 1], day_gan="甲", day_zhi="子")
    assert [ln["六兽"] for ln in lines] == ["青龙", "朱雀", "勾陈", "螣蛇", "白虎", "玄武"]
    lines, _ = _ben([1, 1, 1, 1, 1, 1], day_gan="丁", day_zhi="卯")
    assert lines[0]["六兽"] == "朱雀"
    lines, _ = _ben([1, 1, 1, 1, 1, 1], day_gan="己", day_zhi="巳")
    assert lines[0]["六兽"] == "螣蛇"
    lines, _ = _ben([1, 1, 1, 1, 1, 1], day_gan="辛", day_zhi="未")
    assert lines[0]["六兽"] == "白虎"


# ── 旬空 / 月破 / 暗动 / 六冲六合 ───────────────────────────

def test_xunkong_yuepo():
    # 戊辰日申月戌亥空：乾卦中戌旬空；申月冲寅 → 甲寅月破
    lines, _ = _ben([1, 1, 1, 1, 1, 1])
    assert [ln["支"] for ln in lines if ln["旬空"]] == ["戌"]
    assert [ln["支"] for ln in lines if ln["月破"]] == ["寅"]


def test_andong():
    # 午日冲子：初爻甲子静而暗动；戌爻旬空逢冲不算暗动（冲空）
    lines, _ = _ben([1, 1, 1, 1, 1, 1], day_gan="庚", day_zhi="午")
    assert lines[0]["暗动"] is True
    assert lines[5]["暗动"] is False


def test_chong_he_gua():
    _, z_qian = _ben([1, 1, 1, 1, 1, 1])
    assert z_qian["本卦"]["六冲卦"] is True
    _, z_tai = _ben([1, 1, 1, 0, 0, 0])  # 地天泰：子丑合 寅亥合 辰酉合
    assert z_tai["本卦"]["六合卦"] is True
    _, z_pi = _ben([0, 0, 0, 1, 1, 1])  # 天地否
    assert z_pi["本卦"]["六合卦"] is True


# ── 变卦 ───────────────────────────────────────────────────

def test_bian_gua():
    z = liuyao.zhuanggua([1, 1, 1, 1, 1, 1], [1], "戊", "辰", "申", "戌亥")  # 乾二爻动
    assert z["变卦"]["卦名"] == "天火同人"  # 下卦变离
    cl = z["变卦"]["六爻"]
    assert cl[1]["变出"] is True and sum(ln["变出"] for ln in cl) == 1
    assert cl[1]["干支"] == "己丑"  # 同人下卦离：己卯己丑己亥
    assert cl[1]["六亲"] == "父母"  # 变卦六亲仍以乾宫金定：丑土生金→生我→父母


def test_jing_gua():
    z = liuyao.zhuanggua([1, 1, 1, 1, 1, 1], [], "戊", "辰", "申", "戌亥")
    assert z["变卦"] is None


# ── 起卦集成（qigua 全链路） ─────────────────────────────────

def test_qigua_full_chain():
    g = liuyao.qigua(method="numbers", numbers=[1, 1], question="这次考试能过吗",
                     now=datetime(2026, 8, 22, 14, 0))
    # 1+1 → 乾为天，动爻=(1+1-1)%6=1 → 二爻动 → 变卦天火同人
    assert g["本卦"] == "乾为天" and g["变卦"] == "天火同人"
    zg = g["装卦"]
    assert zg["日干支"] == "戊辰" and zg["月建"] == "申"
    assert zg["旬空"] == "戌亥" and zg["月破"] == "寅"
    assert zg["六兽起"] == "勾陈"  # 戊日起勾陈
    assert zg["本卦"]["卦宫"] == "乾宫（金）"
    assert zg["变卦"]["卦名"] == "天火同人"
    ys = zg["用神"]
    assert ys["用神"] == "父母" and ys["上卦"] is True  # 问考试→父母，乾卦辰戌父母上卦
    assert "三爻" in ys["爻位"]


def test_qigua_reproducible_with_zhuanggua():
    a = liuyao.qigua(method="time", question="测试", now=datetime(2026, 8, 22, 10, 30, 5))
    b = liuyao.qigua(method="time", question="测试", now=datetime(2026, 8, 22, 10, 30, 5))
    assert a["本卦"] == b["本卦"]
    assert a["装卦"]["本卦"]["六爻"] == b["装卦"]["本卦"]["六爻"]


def test_yongshen_hint_variants():
    z = liuyao.zhuanggua([1, 0, 1, 1, 1, 0], [3], "戊", "辰", "申", "戌亥")  # 泽火革
    ys = liuyao.yongshen_hint("这单生意能赚钱吗", z)
    assert ys["用神"] == "妻财" and ys["上卦"] is False
    assert "戊午伏于三爻之下" in ys["伏神"]
    ys = liuyao.yongshen_hint("和女友的感情走向", z)
    assert ys["用神"] == "妻财/官鬼"
    ys = liuyao.yongshen_hint("最近身体怎么样", z)
    assert ys["用神"] == "官鬼"
