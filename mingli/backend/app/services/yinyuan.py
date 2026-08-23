"""姻缘服务（源自月老 yinyuan-skills 知识库）：生肖配对 / 桃花运 / 姻缘签。

确定性计算，不依赖随机数：抽签按「姓名+问题+时辰+日期」哈希，同人同问同刻同签。
"""
from __future__ import annotations

import hashlib
from datetime import datetime
from pathlib import Path

from lunar_python import Solar

ZHI = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"]
SHENGXIAO = ["鼠", "牛", "虎", "兔", "龙", "蛇", "马", "羊", "猴", "鸡", "狗", "猪"]
ZHI_SX = dict(zip(ZHI, SHENGXIAO))

LIUHE = {"子": "丑", "丑": "子", "寅": "亥", "亥": "寅", "卯": "戌", "戌": "卯",
         "辰": "酉", "酉": "辰", "巳": "申", "申": "巳", "午": "未", "未": "午"}
SANHE = [["申", "子", "辰"], ["寅", "午", "戌"], ["巳", "酉", "丑"], ["亥", "卯", "未"]]
LIUCHONG = {"子": "午", "午": "子", "丑": "未", "未": "丑", "寅": "申", "申": "寅",
            "卯": "酉", "酉": "卯", "辰": "戌", "戌": "辰", "巳": "亥", "亥": "巳"}
XIANGHAI = {"子": "未", "未": "子", "丑": "午", "午": "丑", "寅": "巳", "巳": "寅",
            "卯": "辰", "辰": "卯", "申": "亥", "亥": "申", "酉": "戌", "戌": "酉"}
XING = [["子", "卯"], ["寅", "巳", "申"], ["丑", "戌", "未"], ["辰", "辰"], ["午", "午"], ["酉", "酉"], ["亥", "亥"]]

# 桃花位：三合局旺支之冲（申子辰见酉，寅午戌见卯，巳酉丑见午，亥卯未见子）
TAOHUA = {"申": "酉", "子": "酉", "辰": "酉",
          "寅": "卯", "午": "卯", "戌": "卯",
          "巳": "午", "酉": "午", "丑": "午",
          "亥": "子", "卯": "子", "未": "子"}

# 桃花十神类型（桃花支与日主的十神关系）
GAN_SHENG_KE = {  # 日主 → 各天干十神（简化表）
    "甲": {"乙": "劫财", "丙": "食神", "丁": "伤官", "戊": "偏财", "己": "正财", "庚": "七杀", "辛": "正官", "壬": "偏印", "癸": "正印"},
    "乙": {"甲": "劫财", "丙": "伤官", "丁": "食神", "戊": "正财", "己": "偏财", "庚": "正官", "辛": "七杀", "壬": "正印", "癸": "偏印"},
}


def zodiac_match(a_zhi: str, b_zhi: str) -> dict:
    """生肖配对：六合最佳、三合极佳、六冲/刑/害提示。输入年支。"""
    a, b = ZHI_SX.get(a_zhi, a_zhi), ZHI_SX.get(b_zhi, b_zhi)
    az, bz = a_zhi, b_zhi
    points: list[str] = []

    if LIUHE[az] == bz:
        level, core = "六合 · 上吉", f"{a}与{b}六合暗合，心有灵犀，是最佳配对之一"
        points.append("地支六合：默契极高，互补安定")
    elif any(az in g and bz in g for g in SANHE):
        group = next(g for g in SANHE if az in g and bz in g)
        level, core = "三合 · 上吉", f"{a}与{b}同属「{''.join(ZHI_SX[z] for z in group)}」三合局，气场相生"
        points.append("地支三合：目标一致，互相成就")
    elif LIUCHONG[az] == bz:
        level, core = "六冲 · 需磨合", f"{a}与{b}六冲，性格节奏差异大，需刻意磨合包容"
        points.append("地支六冲：易生分歧，聚少离多反而缓和")
    elif XIANGHAI[az] == bz:
        level, core = "相害 · 需注意", f"{a}与{b}相害，暗中损耗，沟通需坦诚"
        points.append("地支相害：小事积累怨气，及时化解")
    else:
        xing = next((g for g in XING if len(g) >= 2 and az in g and bz in g and az != bz), None)
        if xing:
            level, core = "相刑 · 需注意", f"{a}与{b}相刑，易较劲内耗，需要边界感"
            points.append("地支相刑：原则问题互不相让")
        else:
            level, core = "中性 · 平常", f"{a}与{b}无冲无合，关系平稳，靠经营"
            points.append("地支无特殊作用：缘分在人为")

    return {
        "a": a, "b": b, "level": level, "core": core, "points": points,
        "note": "生肖配对仅为参考层（地支关系），不作婚配结论主导；八字合婚请以双方命盘合参为准。",
    }


def taohua_chart(chart: dict) -> dict:
    """桃花分析：从八字盘（标准盘面 chart 字段）找本命桃花与流年桃花。"""
    pillars = chart.get("四柱", {})
    year_zhi = pillars.get("年", "")[1:] or ""
    day_zhi = pillars.get("日", "")[1:] or ""
    if not year_zhi:
        return {"error": "盘面缺少四柱数据"}

    result: dict = {"本命桃花位": {}, "盘中桃花": [], "流年桃花": {}, "note": ""}
    # 本命桃花位（按年支与日支各起一柱）
    for label, zhi in (("按年支", year_zhi), ("按日支", day_zhi)):
        if zhi in TAOHUA:
            t = TAOHUA[zhi]
            result["本命桃花位"][label] = f"{ZHI_SX[t]}（{t}）方向缘分重，{t}年、{t}月、{t}日桃花信号强"

    # 盘中桃花支：四柱地支逢年支/日支起出的桃花
    t_set = {TAOHUA.get(year_zhi), TAOHUA.get(day_zhi)} - {None}
    pos_names = {"年": "年支（祖辈/早年）", "月": "月支（青年/事业圈）", "日": "日支（婚内/配偶）", "时": "时支（晚年/子女缘）"}
    for pos, gz in pillars.items():
        zhi = gz[1:] if len(gz) > 1 else ""
        if zhi in t_set:
            where = pos_names.get(pos, pos)
            kind = "婚内正桃花（日支桃花主配偶缘深）" if pos == "日" else "人缘桃花"
            result["盘中桃花"].append({"柱": pos, "支": zhi, "含义": f"{where}见桃花，{kind}"})

    # 流年桃花：今年年支是否命中桃花支
    now = datetime.now()
    year_now = Solar.fromYmd(now.year, now.month, now.day).getLunar().getYearZhi()
    if year_now in t_set:
        result["流年桃花"] = {"年": now.year, "结论": f"今年{ZHI_SX[year_now]}年恰为本命桃花年，异性缘/社交缘走强"}
    else:
        result["流年桃花"] = {"年": now.year, "结论": f"今年非本命桃花年，感情事重在日常经营"}

    result["note"] = "桃花论法以「申子辰见酉、寅午戌见卯、巳酉丑见午、亥卯未见子」为纲；桃花带合为正缘，逢冲则为波动。仅供传统文化参考。"
    return result


# ── 姻缘签 ──────────────────────────────────────────────

_STICKS: list[dict] | None = None

# 等级通解（签库中第 11 支起原文仅有签诗；签解按月老 skill 的「解读风格指南」按等级补全）
_GRADE_FALLBACK: dict[str, dict[str, str]] = {
    "上上": {
        "interpretation": "此签大吉。天时地利人和俱备，所求之事水到渠成。宜主动把握、果断行动，莫因迟疑错失良机。",
        "love_reading": "姻缘运势极佳。单身者正缘将近，有目标者大胆表白；已有伴侣者感情升温，宜珍惜眼前、用心经营。",
    },
    "上": {
        "interpretation": "此签为吉。大势向好，过程顺遂中偶有小考验，皆是铺垫。顺势而为，保持耐心与真诚。",
        "love_reading": "姻缘运势向好。缘分正在靠近，不必焦虑；多参加社交、多展示真实的自己，好事自然发生。",
    },
    "中上": {
        "interpretation": "此签稳中有进。基础已立，尚需临门一脚。把注意力放在可控的事情上，稳扎稳打即可见效。",
        "love_reading": "感情稳中有进。现有关系可再进一步；单身者宜从熟悉的圈子里发现可能，日久生情胜过一见钟情。",
    },
    "中": {
        "interpretation": "此签平平。当下处于蓄势阶段，不宜冒进亦不必灰心。守常待时，做好分内之事，静候变化。",
        "love_reading": "感情平稳如水。没有大波澜也是福气；若求新缘，先把自己的生活过顺，状态好时缘分更易至。",
    },
    "中下": {
        "interpretation": "此签略有阻滞。所求之事当下条件未齐，强求易生波折。宜暂缓大动作，先修内功、理顺关系。",
        "love_reading": "感情略有起伏，先安抚自己再谈经营。若遇分歧，多听少争；给彼此一点空间，转机常在退一步之后。",
    },
    "下": {
        "interpretation": "此签提醒。当下不宜强求所问之事，凶象化作提醒：检查疏漏、避开争端，稳住阵脚为上。",
        "love_reading": "感情上宜谨慎不宜强求。若正处低谷，先照顾好自己；不适合的关系不必勉强，放下亦是转机。",
    },
    "下下": {
        "interpretation": "此签凶中有救。当下诸事受阻，正是休整蓄力之时；切忌冲动决策。守得云开见月明，转机就在坚持之后。",
        "love_reading": "感情暂处低谷，但绝非定局。先安顿好自己的身心，不因孤独而将就；冬去春自会来，转机已在路上。",
    },
}


def _load_sticks() -> list[dict]:
    global _STICKS
    if _STICKS is None:
        import json

        p = Path(__file__).resolve().parent.parent / "data" / "fortune_sticks.json"
        raw = json.loads(p.read_text(encoding="utf-8"))
        for s in raw:
            fb = _GRADE_FALLBACK.get(s["grade"], _GRADE_FALLBACK["中"])
            if not s.get("interpretation"):
                s["interpretation"] = fb["interpretation"]
                s["generic"] = True
            if not s.get("love_reading"):
                s["love_reading"] = fb["love_reading"]
                s["generic"] = s.get("generic", False) or not s.get("poem")
        _STICKS = raw
    return _STICKS


def draw_stick(name: str, question: str, now: datetime | None = None) -> dict:
    """抽签：确定性哈希（同人同问同日同时辰同签），取 1-100 区间实际签库。"""
    now = now or datetime.now()
    sticks = _load_sticks()
    max_no = max(s["no"] for s in sticks)
    hour_key = (now.hour // 2) + 1  # 时辰序
    raw = f"{name}|{question}|{hour_key}|{now.toordinal()}"
    h = int(hashlib.sha256(raw.encode("utf-8")).hexdigest(), 16)
    target = h % max_no + 1
    # 取签号最接近的一支（签库非连续时）
    stick = min(sticks, key=lambda s: (abs(s["no"] - target), s["no"] > target))
    grade_note = {
        "上上": "天赐良缘，好好把握", "上": "运势向好，顺势而为", "中上": "稳中有进，耐心经营",
        "中": "平平淡淡，守常为要", "中下": "略有阻滞，静待时机", "下": "诸事谨慎，不宜强求", "下下": "缘未至时，修身养性",
    }.get(stick["grade"], "")
    return {
        **stick,
        "drawn_at": now.strftime("%Y年%m月%d日"),
        "grade_note": grade_note,
        "rule": f"签号由「称呼+所问+时辰+日期」确定生成（1–{max_no}），同一时辰重抽不变。",
    }
