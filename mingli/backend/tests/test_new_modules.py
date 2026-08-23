"""择日 / 梅花 / 姻缘 服务的确定性回归。"""
from datetime import date, datetime

from app.services import meihua, yinyuan, zeri


def test_zeri_jianchu_2026():
    # 2026-08-22（丙午年 丙申月 戊辰日）：申月建起「建」，辰日
    info = zeri.day_info(date(2026, 8, 22))
    assert info["day_ganzhi"] == "戊辰"
    idx = (zeri.ZHI.index("辰") - zeri.ZHI.index("申")) % 12
    assert info["jianchu"] == zeri.JIANCHU[idx]
    assert len(info["hours"]) == 12
    assert info["sansha_fang"].endswith("方（午年三煞）") or "方" in info["sansha_fang"]


def test_zeri_yuepo():
    # 找一个确定的月破日：申月（2026-08）中寅日为月破（寅申冲）
    from lunar_python import Solar
    d = date(2026, 8, 22)
    for i in range(31):
        dd = date.fromordinal(d.toordinal() + i)
        lunar = Solar.fromYmd(dd.year, dd.month, dd.day).getLunar()
        if lunar.getDayZhi() == "寅" and lunar.getMonthZhi() == "申":
            assert zeri.day_info(dd)["is_yuepo"] is True
            return
    raise AssertionError("未找到月破验证日")


def test_zeri_recommend_events():
    for event in zeri.EVENT_RULES:
        r = zeri.recommend(event, date(2026, 8, 22), days=30)
        assert len(r["days"]) == 30
        assert r["best_days"] is not None


def test_meihua_numbers_reproducible():
    a = meihua.qigua(method="numbers", numbers=[3, 5], question="测试")
    b = meihua.qigua(method="numbers", numbers=[3, 5], question="测试")
    assert a["本卦"] == b["本卦"] and a["动爻"] == b["动爻"]
    assert a["本卦"]["name"] == "火风鼎"  # 3=离上 5=巽下


def test_meihua_time():
    g = meihua.qigua(method="time", question="测试", now=datetime(2026, 8, 22, 14, 0))
    assert g["本卦"]["name"] and g["体用关系"] in ("比和", "用生体", "用克体", "体生用", "体克用")


def test_zodiac_liuhe():
    r = yinyuan.zodiac_match("子", "丑")  # 鼠牛六合
    assert "六合" in r["level"] and r["a"] == "鼠" and r["b"] == "牛"


def test_zodiac_chong():
    r = yinyuan.zodiac_match("子", "午")  # 鼠马六冲
    assert "六冲" in r["level"]


def test_taohua():
    chart = {"四柱": {"年": "庚午", "月": "甲申", "日": "甲子", "时": "辛未"}}
    r = yinyuan.taohua_chart(chart)
    # 午年桃花在卯；子日桃花在酉 → 盘中无卯酉 → 盘中桃花空
    assert "本命桃花位" in r


def test_sticks_draw_deterministic():
    a = yinyuan.draw_stick("张三", "何时遇正缘", now=datetime(2026, 8, 22, 10, 0))
    b = yinyuan.draw_stick("张三", "何时遇正缘", now=datetime(2026, 8, 22, 10, 30))  # 同时辰
    assert a["no"] == b["no"]
    sticks = yinyuan._load_sticks()
    assert len(sticks) >= 90
    assert a["poem"] and a["interpretation"] and a["love_reading"]
