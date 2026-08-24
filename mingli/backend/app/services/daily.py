"""今日速览 + 黄历（lunar-python 确定性数据）。"""
from __future__ import annotations

from datetime import date, datetime

from lunar_python import Lunar, Solar


def almanac(dt: datetime | None = None) -> dict:
    """某日黄历：干支、宜忌、冲煞、吉祥方位、节气物候、时辰吉凶。"""
    now = dt or datetime.now()
    lunar = Lunar.fromDate(now)
    solar = lunar.getSolar()
    prev_jq, next_jq = lunar.getPrevJieQi(), lunar.getNextJieQi()
    days_to_next = (
        date(next_jq.getSolar().getYear(), next_jq.getSolar().getMonth(), next_jq.getSolar().getDay())
        - date(solar.getYear(), solar.getMonth(), solar.getDay())
    ).days
    # 十二时辰黄道/黑道吉凶（getTimes 返回 13 项含早晚两个子时，取前 12 项与子午流注表同序）
    times = [
        {"zhi": t.getZhi(), "tian_shen": t.getTianShen(), "type": t.getTianShenType(), "luck": t.getTianShenLuck()}
        for t in lunar.getTimes()[:12]
    ]
    return {
        "date": f"{solar.getYear()}-{solar.getMonth():02d}-{solar.getDay():02d}",
        "lunar": f"农历{lunar.getMonthInChinese()}月{lunar.getDayInChinese()}",
        "year_gz": lunar.getYearInGanZhiByLiChun(),
        "month_gz": lunar.getMonthInGanZhiExact(),
        "day_gz": lunar.getDayInGanZhiExact(),
        "yi": lunar.getDayYi()[:12],
        "ji": lunar.getDayJi()[:12],
        "chong": lunar.getDayChongDesc(),
        "sha": lunar.getDaySha(),
        "xiu": f"{lunar.getXiu()}（{lunar.getXiuLuck()}）",  # 二十八宿与吉凶
        "xi_desc": lunar.getDayPositionXiDesc(),
        "fu_shen": lunar.getDayPositionFuDesc(),
        "cai_shen": lunar.getDayPositionCaiDesc(),
        "jieqi": {
            "current": prev_jq.getName(),
            "hou": lunar.getHou(),          # 如「处暑 三候」
            "wu_hou": lunar.getWuHou(),     # 如「鹰乃祭鸟」
            "next": next_jq.getName(),
            "days_to_next": days_to_next,
        },
        "times": times,
    }


def day_ganzhi_today() -> str:
    return Lunar.fromDate(datetime.now()).getDayInGanZhiExact()


def daily_overview(chart_row) -> dict:
    """基于自盘的今日速览：今日干支、大运位置、流日与日主关系。"""
    alm = almanac()
    pan = chart_row.chart
    day_gz = alm["day_gz"]  # 如 甲子
    ri_gan = pan["四柱"]["日"][0]
    # 流日天干十神（简化对照：以日主查流日干）
    from ..engines.bazi.bazi_engine import GAN_WUXING, sheng_ke

    rel = sheng_ke(GAN_WUXING[day_gz[0]], GAN_WUXING[ri_gan])
    rel_map = {
        "a生b": "流日生我（印星日：宜学习、休整、接受滋养）",
        "b生a": "我生流日（食伤日：宜表达、创作、输出）",
        "a克b": "流日克我（官杀日：宜规矩行事、应对压力）",
        "b克a": "我克流日（财星日：宜务实推进、处理财务）",
        "同类": "比劫日：宜协作社交、防意气用事",
    }.get(rel, "")

    year_now = datetime.now().year
    current_dayun = None
    for d in pan["大运"]:
        if d["起"] <= year_now <= d["止"]:
            current_dayun = d
            break

    return {
        "almanac": alm,
        "day_ganzhi": day_gz,
        "birth_year": (chart_row.input_raw or {}).get("year") if isinstance(chart_row.input_raw, dict) else None,
        "dayun_now": current_dayun,
        "dayun_note": (
            f"当前行 {current_dayun['干支']} 大运（{current_dayun['起']}–{current_dayun['止']}），"
            f"距换运还有 {current_dayun['止'] - year_now} 年"
            if current_dayun
            else "未查到当前大运"
        ),
        "day_note": rel_map,
        "fortune_score": _fortune_score_safe(chart_row),
        "note": "民俗文化参考，非科学论断。",
    }


def _fortune_score_safe(chart_row) -> dict | None:
    """今日量化评分（kline 引擎）；八字盘结构异常时静默返回 None，不影响速览。"""
    try:
        from .kline import daily_fortune_score

        return daily_fortune_score(chart_row)
    except Exception:  # noqa: BLE001
        return None
