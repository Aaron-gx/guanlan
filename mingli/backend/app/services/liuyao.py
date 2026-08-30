"""六爻起卦（确定性）：硬币 / 时间 / 数字 三法 + 京房纳甲装卦。

起卦输出本卦、变卦、动爻（二进制爻自下而上，1=阳 0=阴）。
装卦输出：纳甲干支、卦宫世应（京房八宫推导）、六亲（以卦宫五行为主）、
六兽（按起卦日天干起排）、伏神（缺六亲借本宫首卦同位之爻）、
旬空（按日柱）、月破（爻支冲月建）、暗动（日辰冲静爻）、六冲/六合卦、
用神关键词粗筛。深度断卦仍交由 AI 按装卦框架解读。
"""
from __future__ import annotations

import hashlib
import random
from datetime import datetime

from lunar_python import Solar

# 三爻自下而上二进制 → 八纯卦
TRIGRAMS = {
    7: ("乾", "金"), 3: ("兑", "金"), 5: ("离", "火"), 1: ("震", "木"),
    6: ("巽", "木"), 2: ("坎", "水"), 4: ("艮", "土"), 0: ("坤", "土"),
}

# 上卦 × 下卦 → 卦名（标准 64 卦表）
SIXTY_FOUR = {
    ("乾", "乾"): "乾为天", ("乾", "兑"): "天泽履", ("乾", "离"): "天火同人", ("乾", "震"): "天雷无妄",
    ("乾", "巽"): "天风姤", ("乾", "坎"): "天水讼", ("乾", "艮"): "天山遁", ("乾", "坤"): "天地否",
    ("兑", "乾"): "泽天夬", ("兑", "兑"): "兑为泽", ("兑", "离"): "泽火革", ("兑", "震"): "泽雷随",
    ("兑", "巽"): "泽风大过", ("兑", "坎"): "泽水困", ("兑", "艮"): "泽山咸", ("兑", "坤"): "泽地萃",
    ("离", "乾"): "火天大有", ("离", "兑"): "火泽睽", ("离", "离"): "离为火", ("离", "震"): "火雷噬嗑",
    ("离", "巽"): "火风鼎", ("离", "坎"): "火水未济", ("离", "艮"): "火山旅", ("离", "坤"): "火地晋",
    ("震", "乾"): "雷天大壮", ("震", "兑"): "雷泽归妹", ("震", "离"): "雷火丰", ("震", "震"): "震为雷",
    ("震", "巽"): "雷风恒", ("震", "坎"): "雷水解", ("震", "艮"): "雷山小过", ("震", "坤"): "雷地豫",
    ("巽", "乾"): "风天小畜", ("巽", "兑"): "风泽中孚", ("巽", "离"): "风火家人", ("巽", "震"): "风雷益",
    ("巽", "巽"): "巽为风", ("巽", "坎"): "风水涣", ("巽", "艮"): "风山渐", ("巽", "坤"): "风地观",
    ("坎", "乾"): "水天需", ("坎", "兑"): "水泽节", ("坎", "离"): "水火既济", ("坎", "震"): "水雷屯",
    ("坎", "巽"): "水风井", ("坎", "坎"): "坎为水", ("坎", "艮"): "水山蹇", ("坎", "坤"): "水地比",
    ("艮", "乾"): "山天大畜", ("艮", "兑"): "山泽损", ("艮", "离"): "山火贲", ("艮", "震"): "山雷颐",
    ("艮", "巽"): "山风蛊", ("艮", "坎"): "山水蒙", ("艮", "艮"): "艮为山", ("艮", "坤"): "山地剥",
    ("坤", "乾"): "地天泰", ("坤", "兑"): "地泽临", ("坤", "离"): "地火明夷", ("坤", "震"): "地雷复",
    ("坤", "巽"): "地风升", ("坤", "坎"): "地水师", ("坤", "艮"): "地山谦", ("坤", "坤"): "坤为地",
}

YAO_NAMES = ["初", "二", "三", "四", "五", "上"]
SHI_NUM = {1: "一", 2: "二", 3: "三", 4: "四", 5: "五"}
LIUQIN_ALL = {"兄弟", "子孙", "父母", "官鬼", "妻财"}

# 京房纳甲表：卦名 → (内卦天干, 内卦三支[自下而上], 外卦天干, 外卦三支)
NAJIA = {
    "乾": ("甲", "子寅辰", "壬", "午申戌"),
    "坤": ("乙", "未巳卯", "癸", "丑亥酉"),
    "震": ("庚", "子寅辰", "庚", "午申戌"),
    "巽": ("辛", "丑亥酉", "辛", "未巳卯"),
    "坎": ("戊", "寅辰午", "戊", "申戌子"),
    "离": ("己", "卯丑亥", "己", "酉未巳"),
    "艮": ("丙", "辰午申", "丙", "戌子寅"),
    "兑": ("丁", "巳卯丑", "丁", "亥酉未"),
}

GONG_WUXING = {"乾": "金", "兑": "金", "离": "火", "震": "木", "巽": "木", "坎": "水", "艮": "土", "坤": "土"}

# 八纯卦爻（自下而上，1=阳 0=阴）
PURE_BITS = {
    "乾": [1, 1, 1, 1, 1, 1], "兑": [1, 1, 0, 1, 1, 0], "离": [1, 0, 1, 1, 0, 1], "震": [1, 0, 0, 1, 0, 0],
    "巽": [0, 1, 1, 0, 1, 1], "坎": [0, 1, 0, 0, 1, 0], "艮": [0, 0, 1, 0, 0, 1], "坤": [0, 0, 0, 0, 0, 0],
}

SHENG = {"木": "火", "火": "土", "土": "金", "金": "水", "水": "木"}
KE = {"木": "土", "土": "水", "水": "火", "火": "金", "金": "木"}
ZHI_WX = {"子": "水", "丑": "土", "寅": "木", "卯": "木", "辰": "土", "巳": "火",
          "午": "火", "未": "土", "申": "金", "酉": "金", "戌": "土", "亥": "水"}
CHONG = {"子": "午", "午": "子", "丑": "未", "未": "丑", "寅": "申", "申": "寅",
         "卯": "酉", "酉": "卯", "辰": "戌", "戌": "辰", "巳": "亥", "亥": "巳"}
LIUHE = {"子": "丑", "丑": "子", "寅": "亥", "亥": "寅", "卯": "戌", "戌": "卯",
         "辰": "酉", "酉": "辰", "巳": "申", "申": "巳", "午": "未", "未": "午"}

SIX_BEASTS = ["青龙", "朱雀", "勾陈", "螣蛇", "白虎", "玄武"]
BEAST_BY_GAN = {"甲": "青龙", "乙": "青龙", "丙": "朱雀", "丁": "朱雀", "戊": "勾陈",
                "己": "螣蛇", "庚": "白虎", "辛": "白虎", "壬": "玄武", "癸": "玄武"}

# 用神关键词粗筛（顺序即优先级）
_YONGSHEN_RULES = [
    (("婚", "恋", "感情", "姻", "男朋", "女朋", "对象", "复合"), None, "问婚恋感情：男占以妻财为用神、女占以官鬼为用神（需结合占者性别取用）"),
    (("病", "疾", "身体", "健康", "手术"), "官鬼", "问疾病：官鬼为病症，兼看世爻与子孙爻"),
    (("财", "钱", "利", "赚", "亏", "生意", "买卖", "债", "股"), "妻财", "问求财交易"),
    (("官司", "诉讼", "职", "工作", "事业", "升迁", "求职", "考公", "功名"), "官鬼", "问功名事业官司"),
    (("考", "学", "证", "文书", "合同", "协议", "房", "车", "签约"), "父母", "问考试文书契约房车"),
    (("子", "孩", "孕", "宠", "药", "下属", "员工"), "子孙", "问子女医药宠物下属"),
    (("友", "兄", "合伙", "合作", "竞"), "兄弟", "问朋友兄弟合伙竞争"),
]

# 64 卦宫表（惰性构建）：bits 元组 → (宫名, 世爻位 1-6, 卦类型)
_PALACE_TABLE: dict[tuple[int, ...], tuple[str, int, str]] | None = None


def _palace_table() -> dict[tuple[int, ...], tuple[str, int, str]]:
    """京房八宫推导：本宫 → 一至五世（初爻起连续变）→ 游魂（初二三五变）→ 归魂（仅五爻变）。"""
    global _PALACE_TABLE
    if _PALACE_TABLE is not None:
        return _PALACE_TABLE
    table: dict[tuple[int, ...], tuple[str, int, str]] = {}
    for name, pbits in PURE_BITS.items():
        table[tuple(pbits)] = (name, 6, "本宫卦")
    for name, pbits in PURE_BITS.items():
        for k in range(1, 6):
            v = list(pbits)
            for i in range(k):
                v[i] ^= 1
            table[tuple(v)] = (name, k, f"{SHI_NUM[k]}世卦")
        v = list(pbits)
        for i in (0, 1, 2, 4):
            v[i] ^= 1
        table[tuple(v)] = (name, 4, "游魂卦")
        v = list(pbits)
        v[4] ^= 1
        table[tuple(v)] = (name, 3, "归魂卦")
    _PALACE_TABLE = table
    return table


def _hexagram_name(bits: list[int]) -> str:
    lower = TRIGRAMS[bits[0] * 1 + bits[1] * 2 + bits[2] * 4]
    upper = TRIGRAMS[bits[3] * 1 + bits[4] * 2 + bits[5] * 4]
    return SIXTY_FOUR[(upper[0], lower[0])]


def _liuqin(zhi: str, gong_wx: str) -> str:
    """六亲：以卦宫五行为「我」，按爻支五行生克定六亲。"""
    wx = ZHI_WX[zhi]
    if wx == gong_wx:
        return "兄弟"
    if SHENG[gong_wx] == wx:
        return "子孙"
    if SHENG[wx] == gong_wx:
        return "父母"
    if KE[wx] == gong_wx:
        return "官鬼"
    return "妻财"


def _najia_lines(bits: list[int]) -> list[dict]:
    """京房纳甲：内卦纳内干、外卦纳外干，各爻配地支。自下而上。"""
    lower = TRIGRAMS[bits[0] + bits[1] * 2 + bits[2] * 4][0]
    upper = TRIGRAMS[bits[3] + bits[4] * 2 + bits[5] * 4][0]
    lines = []
    for i in range(6):
        if i < 3:
            gan, zhi = NAJIA[lower][0], NAJIA[lower][1][i]
        else:
            gan, zhi = NAJIA[upper][2], NAJIA[upper][3][i - 3]
        lines.append({"位": YAO_NAMES[i], "干": gan, "支": zhi, "干支": gan + zhi,
                      "五行": ZHI_WX[zhi], "阳": bool(bits[i])})
    return lines


def zhuanggua(bits: list[int], moving: list[int], day_gan: str, day_zhi: str,
              month_zhi: str, xunkong: str) -> dict:
    """京房纳甲装卦：本卦 + 变卦完整结构。"""
    palace, shi, gua_type = _palace_table()[tuple(bits)]
    gong_wx = GONG_WUXING[palace]
    ying = (shi + 2) % 6 + 1  # 应与世隔两位
    beast0 = SIX_BEASTS.index(BEAST_BY_GAN[day_gan])

    lines = _najia_lines(bits)
    present: set[str] = set()
    for i, ln in enumerate(lines):
        ln["六亲"] = _liuqin(ln["支"], gong_wx)
        present.add(ln["六亲"])
        ln["六兽"] = SIX_BEASTS[(beast0 + i) % 6]
        ln["世应"] = "世" if i == shi - 1 else "应" if i == ying - 1 else ""
        ln["动"] = i in moving
        ln["旬空"] = ln["支"] in xunkong
        ln["月破"] = ln["支"] == CHONG[month_zhi]
        # 暗动：静爻、非旬空，被日辰所冲
        ln["暗动"] = (not ln["动"]) and (not ln["旬空"]) and CHONG[day_zhi] == ln["支"]
        ln["伏神"] = None

    # 伏神：本卦所缺六亲，借本宫首卦同位之爻
    if LIUQIN_ALL - present:
        pure_lines = _najia_lines(PURE_BITS[palace])
        for need in LIUQIN_ALL - present:
            for i, pl in enumerate(pure_lines):
                if _liuqin(pl["支"], gong_wx) == need:
                    lines[i]["伏神"] = {"干支": pl["干支"], "五行": pl["五行"], "六亲": need}

    pairs = [(0, 3), (1, 4), (2, 5)]
    chong_gua = all(CHONG[lines[a]["支"]] == lines[b]["支"] for a, b in pairs)
    he_gua = all(LIUHE[lines[a]["支"]] == lines[b]["支"] for a, b in pairs)

    ben = {
        "卦名": _hexagram_name(bits),
        "卦宫": f"{palace}宫（{gong_wx}）",
        "卦类型": gua_type,
        "世": f"{YAO_NAMES[shi - 1]}爻",
        "应": f"{YAO_NAMES[ying - 1]}爻",
        "六冲卦": chong_gua,
        "六合卦": he_gua,
        "六爻": lines,
    }

    bian = None
    if moving:
        changed = list(bits)
        for i in moving:
            changed[i] ^= 1
        clines = _najia_lines(changed)
        for i, ln in enumerate(clines):
            ln["六亲"] = _liuqin(ln["支"], gong_wx)  # 变卦六亲仍以本卦宫定
            ln["变出"] = i in moving
        bian = {"卦名": _hexagram_name(changed), "卦宫": f"{palace}宫（{gong_wx}）", "六爻": clines}

    return {"本卦": ben, "变卦": bian}


def yongshen_hint(question: str, zhuang: dict) -> dict:
    """按所问之事关键词粗筛用神，并查其上卦/伏神情况。"""
    q = question or ""
    target: str | None = "世爻"
    desc = "未匹配到明确事项，默认以世爻为用（关键词粗筛，请结合实际所问确认）"
    for keys, t, d in _YONGSHEN_RULES:
        if any(k in q for k in keys):
            target, desc = t, d
            break
    hint = {"用神": target or "妻财/官鬼", "口径": desc, "方式": "关键词粗筛"}
    if target == "世爻":
        hint["上卦"] = True
        return hint
    if not target:
        return hint

    ben_lines = zhuang["本卦"]["六爻"]
    hits = [ln for ln in ben_lines if ln["六亲"] == target]
    if hits:
        hint["上卦"] = True
        hint["爻位"] = "、".join(
            f"{ln['位']}爻{ln['干支']}{ln['五行']}（{'动' if ln['动'] else '静'}）" for ln in hits)
    else:
        hint["上卦"] = False
        fs = [ln for ln in ben_lines if ln["伏神"] and ln["伏神"]["六亲"] == target]
        if fs:
            hint["伏神"] = "、".join(f"{ln['伏神']['干支']}伏于{ln['位']}爻之下" for ln in fs)
    return hint


def _coins_once(rng: random.Random) -> int:
    """三硬币：背=3 字=2，合计 6/7/8/9（6 老阴动、9 老阳动）。"""
    return sum(rng.choice((2, 3)) for _ in range(3))


def _yao_from_value(v: int) -> tuple[int, bool]:
    """(爻阴阳, 是否动爻)。7少阳 8少阴 6老阴 9老阳。"""
    return ((1 if v in (7, 9) else 0), v in (6, 9))


def qigua(method: str = "coins", question: str = "", numbers: list[int] | None = None,
          now: datetime | None = None, values: list[int] | None = None) -> dict:
    """起卦。method: coins（摇六次）/ time（当下时间）/ numbers（报两数）/ values（前端现摇硬币的六次合计 6/7/8/9）。"""
    now = (now or datetime.now()).replace(microsecond=0)
    rng = random.Random()
    if method == "values" and values and len(values) == 6 and all(v in (6, 7, 8, 9) for v in values):
        source = "现摇硬币（六次亲手摇）"
    else:
        if method == "values":
            method = "coins"  # 掷值不合法退回随机硬币
        if method == "time":
            seed = f"{now}{question}"
            rng = random.Random(int(hashlib.sha256(seed.encode()).hexdigest()[:12], 16))
            source = "时间起卦（含所问之事，同秒同问可复现）"
        elif method == "numbers" and numbers and len(numbers) >= 2:
            seed = f"{numbers[0]}-{numbers[1]}-{question}"
            rng = random.Random(int(hashlib.sha256(seed.encode()).hexdigest()[:12], 16))
            source = f"数字起卦（{numbers[:2]}）"
        else:
            method = "coins"
            source = "硬币起卦（每次独立随机）"

    if method == "numbers":
        # 梅花式：上卦=数1 先天卦数，下卦=数2，动爻=(数1+数2-1) mod 6
        # 先天数序：乾1 兑2 离3 震4 巽5 坎6 艮7 坤8
        xian_tian = ["乾", "兑", "离", "震", "巽", "坎", "艮", "坤"]
        bits = []
        for n in (numbers[1], numbers[0]):  # 下卦在前拼爻，上卦在后（爻自下而上）
            name = xian_tian[(n - 1) % 8]
            val = [k for k, v in TRIGRAMS.items() if v[0] == name][0]
            bits += [val & 1, (val >> 1) & 1, (val >> 2) & 1]
        moving = [(numbers[0] + numbers[1] - 1) % 6]
        up = TRIGRAMS[bits[3] + bits[4] * 2 + bits[5] * 4]
        low = TRIGRAMS[bits[0] + bits[1] * 2 + bits[2] * 4]
    else:
        # coins：随机摇六次；values：用前端现摇的六次合计。装卦口径一致。
        if method != "values":
            values = [_coins_once(rng) for _ in range(6)]
        bits, moving = [], []
        for i, v in enumerate(values):
            yang, dong = _yao_from_value(v)
            bits.append(yang)
            if dong:
                moving.append(i)
        up = TRIGRAMS[bits[3] + bits[4] * 2 + bits[5] * 4]
        low = TRIGRAMS[bits[0] + bits[1] * 2 + bits[2] * 4]

    original_name = _hexagram_name(bits)
    changed = list(bits)
    for i in moving:
        changed[i] ^= 1
    changed_name = _hexagram_name(changed) if moving else original_name

    # 起卦时刻的日/月干支与旬空（六兽、旬空、月破的依据）
    lunar = Solar.fromYmdHms(now.year, now.month, now.day, now.hour, now.minute, 0).getLunar()
    day_gan, day_zhi, month_zhi = lunar.getDayGan(), lunar.getDayZhi(), lunar.getMonthZhi()
    xunkong = lunar.getDayXunKong()
    zhuang = zhuanggua(bits, moving, day_gan, day_zhi, month_zhi, xunkong)
    yongshen = yongshen_hint(question, zhuang)

    return {
        "method": method,
        "source": source,
        "question": question,
        "六爻": [
            {
                "位": YAO_NAMES[i],
                "爻": "阳爻 ▅▅▅▅▅" if bits[i] else "阴爻 ▅▅ ▅▅",
                "动": i in moving,
            }
            for i in range(5, -1, -1)  # 上爻在前展示
        ],
        "本卦": original_name,
        "变卦": changed_name if moving else "无（静卦）",
        "动爻": [f"{YAO_NAMES[i]}爻" for i in moving],
        "上卦": up,
        "下卦": low,
        "cast_at": now.isoformat(timespec="seconds"),
        "装卦": {
            "体系": "京房纳甲",
            "日干支": day_gan + day_zhi,
            "月建": month_zhi,
            "旬空": xunkong,
            "月破": CHONG[month_zhi],
            "六兽起": BEAST_BY_GAN[day_gan],
            "本卦": zhuang["本卦"],
            "变卦": zhuang["变卦"],
            "用神": yongshen,
        },
        "note": "已装卦：纳甲干支、六亲、世应、六兽、伏神、旬空、月破；用神为关键词粗筛，深度断卦需 AI 深读。",
    }
