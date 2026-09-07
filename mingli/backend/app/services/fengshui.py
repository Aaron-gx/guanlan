"""地图风水（P4 v0）：玄空飞星排盘（确定性）+ 峦头高程粗筛。

- 飞星：下元九运口径，坐向 24 山 → 山星/向星入中顺逆飞（沈氏玄空）。
- 峦头：对圈地采样高程做形态粗筛（高低差/坡向/背山面水 heuristic），
  明确标注为粗筛与参考，不构成购置/布局决策依据。
"""
from __future__ import annotations

# 24 山：每卦三山，[卦数, 天元龙属性地/天/人, 阴阳]
# 阴阳按三元龙：四正卦（坎离震兑）天元为阴干支……此处用通行 24 山阴阳表
MOUNTAINS: dict[str, tuple[int, str, int]] = {
    # 坎一（壬子癸）
    "壬": (1, "地", 1), "子": (1, "天", 0), "癸": (1, "人", 0),
    # 艮八（丑艮寅）
    "丑": (8, "地", 0), "艮": (8, "天", 1), "寅": (8, "人", 1),
    # 震三（甲卯乙）
    "甲": (3, "地", 1), "卯": (3, "天", 0), "乙": (3, "人", 0),
    # 巽四（辰巽巳）
    "辰": (4, "地", 0), "巽": (4, "天", 1), "巳": (4, "人", 1),
    # 离九（丙午丁）
    "丙": (9, "地", 1), "午": (9, "天", 0), "丁": (9, "人", 0),
    # 坤二（未坤申）
    "未": (2, "地", 0), "坤": (2, "天", 1), "申": (2, "人", 1),
    # 兑七（庚酉辛）
    "庚": (7, "地", 1), "酉": (7, "天", 0), "辛": (7, "人", 0),
    # 乾六（戌乾亥）
    "戌": (6, "地", 0), "乾": (6, "天", 1), "亥": (6, "人", 1),
}

PALACE_ORDER = ["中", "乾(西北)", "兑(西)", "艮(东北)", "离(南)", "坎(北)", "坤(西南)", "震(东)", "巽(东南)"]
# 洛书飞泊轨迹：中→乾→兑→艮→离→坎→坤→震→巽（洛书数序）


def current_period(year: int) -> int:
    """三元九运：1864 甲子起一运，每运 20 年。"""
    return ((year - 1864) // 20) % 9 + 1


def _fly(center: int, forward: bool) -> dict[str, int]:
    """从中宫起飞：顺飞 +1、逆飞 -1，按洛书轨迹落宫。"""
    result: dict[str, int] = {}
    star = center
    for palace in PALACE_ORDER:
        result[palace] = star % 9 or 9
        star += 1 if forward else -1
    return result


def xuanxuang_feixing(year: int, zhou_shan: str, xiang_shan: str) -> dict:
    """玄空飞星排盘：某年运数下，坐 X 向 Y（24 山，坐向相对）。"""
    if zhou_shan not in MOUNTAINS or xiang_shan not in MOUNTAINS:
        return {"error": "坐向须为 24 山名（如 子/午/乾/巽 等）"}

    period = current_period(year)
    yun_pan = _fly(period, True)  # 运盘恒顺飞

    # 山星：运盘中坐山所在宫的星入中；向星：向方所在宫的星入中
    zhou_gua, zhou_yuan, zhou_yinyang = MOUNTAINS[zhou_shan]
    xiang_gua, xiang_yuan, xiang_yinyang = MOUNTAINS[xiang_shan]

    # 运盘按卦（24山归卦），取该卦宫的运星
    gua_palace = {"坎": "坎(北)", "艮": "艮(东北)", "震": "震(东)", "巽": "巽(东南)",
                  "离": "离(南)", "坤": "坤(西南)", "兑": "兑(西)", "乾": "乾(西北)"}
    zhou_gong_xing = yun_pan[_palace_of(zhou_gua)]
    xiang_gong_xing = yun_pan[_palace_of(xiang_gua)]

    # 入中星的阴阳随所坐/所向山的三元龙：阳顺阴逆（替卦不做，下卦口径）
    shan_pan = _fly(zhou_gong_xing, forward=bool(zhou_yinyang))
    xiang_pan = _fly(xiang_gong_xing, forward=bool(xiang_yinyang))

    notes = []
    wang = period
    for palace in PALACE_ORDER:
        if shan_pan[palace] == wang:
            notes.append(f"山星{wang}到{palace}（旺山，利人丁健康）")
        if xiang_pan[palace] == wang:
            notes.append(f"向星{wang}到{palace}（旺向，利财禄）")

    period_cn = "一二三四五六七八九"[period - 1]
    return {
        "year": year,
        "period": f"{period_cn}运",
        "坐向": f"坐{zhou_shan}向{xiang_shan}",
        "运盘": yun_pan,
        "山星盘": shan_pan,
        "向星盘": xiang_pan,
        "要点": notes or ["无当运星到向到山（可结合形局再判伏吟/反吟，属进阶）"],
        "note": "下卦口径（未做替卦）；玄空为传统堪舆参考，非环境科学结论。",
    }


def _palace_of(gua: int) -> str:
    return {1: "坎(北)", 8: "艮(东北)", 3: "震(东)", 4: "巽(东南)",
            9: "离(南)", 2: "坤(西南)", 7: "兑(西)", 6: "乾(西北)"}[gua]


def luantou_analysis(samples: list[dict]) -> dict:
    """圈地高程粗筛。samples: [{lat, lng, elevation}...]（米）。

    粗筛 heuristic：
    - 起伏 relief = max-min：<20m 平缓，20-100m 起伏有致，>150m 陡峭；
    - 北/东北侧高、南/西南侧低 → 「背山面水/明堂开阔」传统吉形倾向；
    - 反之标注为坐低向高，需人工再判。
    """
    if not samples or len(samples) < 4:
        return {"error": "高程采样点不足（至少 4 点）"}

    lats = [s["lat"] for s in samples]
    lngs = [s["lng"] for s in samples]
    clat, clng = sum(lats) / len(lats), sum(lngs) / len(lngs)
    elevs = [s["elevation"] for s in samples]

    north = [s["elevation"] for s in samples if s["lat"] > clat]
    south = [s["elevation"] for s in samples if s["lat"] <= clat]
    n_avg = sum(north) / len(north) if north else 0
    s_avg = sum(south) / len(south) if south else 0
    diff = n_avg - s_avg

    relief = max(elevs) - min(elevs)
    if relief < 20:
        terrain = "平缓开阔（起伏 %d 米）" % relief
    elif relief <= 100:
        terrain = "起伏有致（起伏 %d 米）" % relief
    else:
        terrain = "地形陡峭（起伏 %d 米），需实地再判" % relief

    if diff > 3:
        form = f"北侧均高 {diff:.0f} 米：具「背高面低」传统格局倾向（背山面明堂）"
    elif diff < -3:
        form = f"南侧均高 {-diff:.0f} 米：坐低向高，传统上需以高大建筑为靠再判"
    else:
        form = "南北高差不大：格局平担，以向水/路形再判"

    return {
        "center": {"lat": round(clat, 5), "lng": round(clng, 5)},
        "elevation_min": min(elevs),
        "elevation_max": max(elevs),
        "relief": relief,
        "terrain": terrain,
        "form": form,
        "conclusion": f"峦头粗筛：{terrain}；{form}。理气（飞星）另需坐向与建造年运。",
        "samples": [
            {"lng": round(s["lng"], 5), "lat": round(s["lat"], 5), "elevation": s["elevation"]}
            for s in samples
        ],
        "data_source": "OpenTopodata · SRTM 90m 公开高程数据（后端实时采样，非预设值）",
        "confidence": "coarse-filter",
        "disclaimer": "基于公开高程数据的自动粗筛，不可替代实地堪舆；不构成置业决策依据。",
    }
