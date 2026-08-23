"""梅花易数起卦（确定性）：时间起卦 / 报数起卦 → 本卦/互卦/变卦 + 体用生克断语。"""
from __future__ import annotations

from datetime import datetime

from lunar_python import Solar

# 先天八卦序（数→卦），五行
BAGUA = ["乾", "兑", "离", "震", "巽", "坎", "艮", "坤"]  # 1..8
GUA_WUXING = {"乾": "金", "兑": "金", "离": "火", "震": "木", "巽": "木", "坎": "水", "艮": "土", "坤": "土"}
GUA_SYMBOL = {"乾": "☰", "兑": "☱", "离": "☲", "震": "☳", "巽": "☴", "坎": "☵", "艮": "☶", "坤": "☷"}
ZHI = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"]
SHENG = {"木": "火", "火": "土", "土": "金", "金": "水", "水": "木"}
KE = {"木": "土", "土": "水", "水": "火", "火": "金", "金": "木"}

# 六十四卦名（上卦×下卦），行=上卦，列=下卦，按先天序
GUA64 = {
    ("乾", "乾"): "乾为天", ("兑", "乾"): "泽天夬", ("离", "乾"): "火天大有", ("震", "乾"): "雷天大壮",
    ("巽", "乾"): "风天小畜", ("坎", "乾"): "水天需", ("艮", "乾"): "山天大畜", ("坤", "乾"): "地天泰",
    ("乾", "兑"): "天泽履", ("兑", "兑"): "兑为泽", ("离", "兑"): "火泽睽", ("震", "兑"): "雷泽归妹",
    ("巽", "兑"): "风泽中孚", ("坎", "兑"): "水泽节", ("艮", "兑"): "山泽损", ("坤", "兑"): "地泽萃",
    ("乾", "离"): "天火同人", ("兑", "离"): "泽火革", ("离", "离"): "离为火", ("震", "离"): "雷火丰",
    ("巽", "离"): "风火家人", ("坎", "离"): "水火既济", ("艮", "离"): "山火贲", ("坤", "离"): "地火明夷",
    ("乾", "震"): "天雷无妄", ("兑", "震"): "泽雷随", ("离", "震"): "火雷噬嗑", ("震", "震"): "震为雷",
    ("巽", "震"): "风雷益", ("坎", "震"): "水雷屯", ("艮", "震"): "山雷颐", ("坤", "震"): "地雷复",
    ("乾", "巽"): "天风姤", ("兑", "巽"): "泽风大过", ("离", "巽"): "火风鼎", ("震", "巽"): "雷风恒",
    ("巽", "巽"): "巽为风", ("坎", "巽"): "水风井", ("艮", "巽"): "山风蛊", ("坤", "巽"): "地风升",
    ("乾", "坎"): "天水讼", ("兑", "坎"): "泽水困", ("离", "坎"): "火水未济", ("震", "坎"): "雷水解",
    ("巽", "坎"): "风水涣", ("坎", "坎"): "坎为水", ("艮", "坎"): "山水蒙", ("坤", "坎"): "地水师",
    ("乾", "艮"): "天山遁", ("兑", "艮"): "泽山咸", ("离", "艮"): "火山旅", ("震", "艮"): "雷山小过",
    ("巽", "艮"): "风山渐", ("坎", "艮"): "水山蹇", ("艮", "艮"): "艮为山", ("坤", "艮"): "地山谦",
    ("乾", "坤"): "天地否", ("兑", "坤"): "泽地萃", ("离", "坤"): "火地晋", ("震", "坤"): "雷地豫",
    ("巽", "坤"): "风地观", ("坎", "坤"): "水地比", ("艮", "坤"): "山地剥", ("坤", "坤"): "坤为地",
}


def _gua(n: int) -> str:
    return BAGUA[(n - 1) % 8]


def _yao_from(gua: str) -> list[int]:
    """卦的六爻（自下而上，1阳0阴），按先天卦的三爻结构。"""
    idx = BAGUA.index(gua) + 1  # 1..8 的二进制
    # 先天卦爻：乾111 兑110 离101 震100 巽011 坎010 艮001 坤000（自下而上）
    structure = {"乾": (1, 1, 1), "兑": (1, 1, 0), "离": (1, 0, 1), "震": (1, 0, 0),
                 "巽": (0, 1, 1), "坎": (0, 1, 0), "艮": (0, 0, 1), "坤": (0, 0, 0)}
    return list(structure[gua]) * 1 + []  # 下三爻


def qigua(method: str = "time", numbers: list[int] | None = None,
          question: str = "", now: datetime | None = None) -> dict:
    """起卦。time=时间起卦（年支+月+日 / +时支），numbers=报两数。"""
    now = now or datetime.now()
    if method == "numbers":
        if not numbers or len(numbers) < 2:
            raise ValueError("报数起卦需要两个数字")
        up_n, down_n = numbers[0], numbers[1]
        dong = (numbers[0] + numbers[1]) % 6 or 6
        source = f"报数起卦（{numbers[0]}、{numbers[1]}）"
    else:
        lunar = Solar.fromYmdHms(now.year, now.month, now.day, now.hour, now.minute, 0).getLunar()
        zhi_idx = ZHI.index(lunar.getTimeZhi()) + 1
        m, d = abs(lunar.getMonth()), lunar.getDay()
        up_n = (zhi_idx + m + d) % 8 or 8
        down_n = (zhi_idx + m + d + zhi_idx) % 8 or 8
        dong = (zhi_idx + m + d + zhi_idx) % 6 or 6
        source = f"时间起卦（{lunar.getYearInGanZhi()}年 {lunar.getMonthInChinese()}月{lunar.getDayInChinese()}日 {lunar.getTimeZhi()}时）"

    up, down = _gua(up_n), _gua(down_n)
    ben = {"name": GUA64[(up, down)], "up": up, "down": down,
           "up_symbol": GUA_SYMBOL[up], "down_symbol": GUA_SYMBOL[down],
           "up_wuxing": GUA_WUXING[up], "down_wuxing": GUA_WUXING[down]}

    # 互卦：二三四爻为下互，三四五爻为上互（六爻 = 下卦三爻 + 上卦三爻，自下而上）
    yaos = _yao_from(down) + _yao_from(up)
    hu_down = BAGUA[(yaos[1] * 4 + yaos[2] * 2 + yaos[3]) - 1] if (yaos[1] * 4 + yaos[2] * 2 + yaos[3]) >= 1 else "坤"
    hu_up = BAGUA[(yaos[2] * 4 + yaos[3] * 2 + yaos[4]) - 1] if (yaos[2] * 4 + yaos[3] * 2 + yaos[4]) >= 1 else "坤"
    hu = {"name": GUA64[(hu_up, hu_down)], "up": hu_up, "down": hu_down,
          "up_symbol": GUA_SYMBOL[hu_up], "down_symbol": GUA_SYMBOL[hu_down]}

    # 变卦：动爻变阴阳
    changed = yaos[:]
    changed[dong - 1] = 1 - changed[dong - 1]
    def _to_gua(tri):
        v = tri[0] * 4 + tri[1] * 2 + tri[2]
        return BAGUA[v - 1] if v >= 1 else "坤"
    bian_down, bian_up = _to_gua(changed[:3]), _to_gua(changed[3:])
    bian = {"name": GUA64[(bian_up, bian_down)], "up": bian_up, "down": bian_down,
            "up_symbol": GUA_SYMBOL[bian_up], "down_symbol": GUA_SYMBOL[bian_down]}

    # 体用：动爻所在之卦为「用」，不动为「体」
    dong_in_up = dong > 3
    ti_gua, yong_gua = (down, up) if dong_in_up else (up, down)
    ti_wx, yong_wx = GUA_WUXING[ti_gua], GUA_WUXING[yong_gua]
    if yong_wx == ti_wx:
        relation, verdict = "比和", "体用比和，事情平稳可成，进程顺利"
    elif SHENG[yong_wx] == ti_wx:
        relation, verdict = "用生体", "用生体，大吉——外部助力来生，所求易成且有收获"
    elif KE[yong_wx] == ti_wx:
        relation, verdict = "用克体", "用克体，不吉——外部压力克制自身，所求多阻，宜缓行"
    elif SHENG[ti_wx] == yong_wx:
        relation, verdict = "体生用", "体生用，小耗——自身付出生外部，费力耗损但可维系"
    else:
        relation, verdict = "体克用", "体克用，小吉——自身掌控局面，努力可成但需费力"

    dong_pos = f"{'上' if dong_in_up else '下'}卦第{(dong - 1) % 3 + 1}爻"

    return {
        "method": method, "source": source, "question": question,
        "本卦": ben, "互卦": hu, "变卦": bian,
        "动爻": dong, "动爻位置": dong_pos,
        "体卦": {"卦": ti_gua, "五行": ti_wx}, "用卦": {"卦": yong_gua, "五行": yong_wx},
        "体用关系": relation, "断语": verdict,
        "note": "梅花以体用生克为纲：用生体、比和为吉；体克用小吉；体生用小耗；用克体不吉。互卦看过程，变卦看结果。",
    }
