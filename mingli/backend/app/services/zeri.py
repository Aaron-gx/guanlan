"""择日学服务（源自堪舆子 fengshui.skill 的 zeri.md 知识库）。

确定性计算：
- 建除十二神（月建起「建」，数至日支）；
- 月破日（日支冲月支）；
- 三煞方（年支三合局对冲方）；
- 十二时辰黄黑道（日支起青龙，顺布十二神）；
- 常见事项的建除宜忌推荐。
"""
from __future__ import annotations

from datetime import date

from lunar_python import Solar

ZHI = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"]
JIANCHU = ["建", "除", "满", "平", "定", "执", "破", "危", "成", "收", "开", "闭"]

CHONG = {  # 六冲
    "子": "午", "午": "子", "丑": "未", "未": "丑", "寅": "申", "申": "寅",
    "卯": "酉", "酉": "卯", "辰": "戌", "戌": "辰", "巳": "亥", "亥": "巳",
}

SANSHA = {  # 年支三合局 → 三煞方
    "申": "南", "子": "南", "辰": "南",
    "寅": "北", "午": "北", "戌": "北",
    "巳": "东", "酉": "东", "丑": "东",
    "亥": "西", "卯": "西", "未": "西",
}

# 十二时辰黄黑道：青龙起初时（按日支），顺布十二神
QINGLONG_START = {"子": "申", "午": "申", "丑": "戌", "未": "戌", "寅": "子", "申": "子",
                  "卯": "寅", "酉": "寅", "辰": "辰", "戌": "辰", "巳": "午", "亥": "午"}
SHIERSHEN = ["青龙", "明堂", "天刑", "朱雀", "金匮", "天德", "白虎", "玉堂", "天牢", "玄武", "司命", "勾陈"]
HUANGDAO = {"青龙", "明堂", "金匮", "天德", "玉堂", "司命"}  # 黄道吉时

# 通行建除宜忌（事项 → 宜的十二神 / 忌的十二神）
# 口径：通行黄历建除十二神宜忌（除危定执成开为吉神用事日，建满平收闭次之，破日大事勿用），
# 各事项按《玉匣记》/通行黄历习惯归并；note 附传统禁忌提示。
EVENT_RULES: dict[str, dict] = {
    "入宅": {"yi": ["定", "成", "开", "危"], "ji": ["破", "平", "闭"], "note": "忌月破、三煞方动土；宜午前入宅"},
    "搬家": {"yi": ["除", "定", "成", "开"], "ji": ["破", "平", "收", "闭"], "note": "移徙宜除旧定成之日；忌月破、往亡"},
    "安床": {"yi": ["定", "执", "危", "成"], "ji": ["破", "建", "平"], "note": "危日安床为传统口诀；忌月破、杨公忌"},
    "开业": {"yi": ["满", "成", "开"], "ji": ["破", "平", "收", "闭"], "note": "忌月破、受死日；宜开日开业"},
    "动土": {"yi": ["定", "执", "成"], "ji": ["破", "建", "平"], "note": "避当年三煞方与岁破方；月破日不可动土"},
    "装修": {"yi": ["除", "定", "执", "成", "开"], "ji": ["破", "建"], "note": "修造宜除定执成开；忌月破、四离四绝日"},
    "上梁": {"yi": ["定", "执", "危", "成"], "ji": ["破", "建", "平"], "note": "上梁与动土同忌月破、三煞方"},
    "婚嫁": {"yi": ["定", "成", "开", "满"], "ji": ["破", "平", "收", "闭", "危"], "note": "忌月破、厌对；宜定成开日"},
    "订婚": {"yi": ["定", "成", "开"], "ji": ["破", "平", "收"], "note": "纳采纳征宜定成；领证可参照此条与婚嫁"},
    "签约": {"yi": ["定", "成", "开"], "ji": ["破", "平"], "note": "宜定日签约，忌破日立约"},
    "出行": {"yi": ["建", "满", "平", "开"], "ji": ["破", "闭"], "note": "忌月破、往亡日出远门"},
    "求职": {"yi": ["建", "成", "开"], "ji": ["破", "闭"], "note": "建日宜出行赴任见工；面试亦参照此条"},
    "考试": {"yi": ["建", "定", "成", "开"], "ji": ["破", "平"], "note": "赴考宜建成开日；忌破日、往亡"},
    "入学": {"yi": ["收", "成", "开", "定"], "ji": ["破", "闭"], "note": "收日宜入学；开学报到亦参照此条"},
    "买车": {"yi": ["满", "成", "开"], "ji": ["破", "平", "收"], "note": "交易纳财宜满成开；提车另避与自己生肖相冲之日"},
    "求医": {"yi": ["除", "破", "开", "成"], "ji": ["满"], "note": "除日疗病、破日求医为传统口诀；满日忌服药"},
    "诉讼": {"yi": ["除", "执", "开"], "ji": ["定", "成", "破"], "note": "定成日忌兴词讼；破日大事勿用"},
    "祭祀": {"yi": ["建", "除", "满", "定", "执", "成", "开"], "ji": ["破"], "note": "祭祀诸吉日皆宜，破日不举"},
    "祈福": {"yi": ["满", "定", "成", "开"], "ji": ["破", "平"], "note": "满日祈福为传统口诀；忌月破"},
    "安葬": {"yi": ["闭"], "ji": ["开", "收", "破"], "note": "闭日宜安葬；开收日忌之。重丧、三丧日另须回避（本表未列）"},
}

JIANCHU_NOTE = {
    "建": "宜出行赴任、见工；忌动土开仓",
    "除": "宜除旧布新、疗病扫舍；忌开市嫁娶",
    "满": "宜祈福嫁娶、开市交易；忌服药",
    "平": "宜修路平整、修饰垣墙；忌大事",
    "定": "宜订婚签约、入宅安床；忌诉讼",
    "执": "宜捕捉执事、祈福；忌搬迁开市",
    "破": "宜破屋拆卸、求医治病；忌万事吉利",
    "危": "宜安床设帐；忌登高行船",
    "成": "宜开市入宅、嫁娶毕业；忌诉讼",
    "收": "宜纳财入学、收货入仓；忌放债安葬",
    "开": "宜开市入宅、开工求医；忌安葬",
    "闭": "宜安葬筑堤、修补；忌开市入宅",
}


def _lunar_of(d: date):
    return Solar.fromYmd(d.year, d.month, d.day).getLunar()


def day_info(d: date) -> dict:
    """单日择日信息：农历、干支、建除神、月破、黄黑道时辰表。"""
    lunar = _lunar_of(d)
    day_zhi = lunar.getDayZhi()
    month_zhi = lunar.getMonthZhi()
    year_zhi = lunar.getYearZhi()
    # 建除：月建（月支）为「建」，顺数至日支
    jc = JIANCHU[(ZHI.index(day_zhi) - ZHI.index(month_zhi)) % 12]
    is_yuepo = CHONG[day_zhi] == month_zhi

    # 十二时辰黄黑道：日支定青龙起初时，顺布
    start = ZHI.index(QINGLONG_START[day_zhi])
    hours = []
    for i in range(12):
        zhi = ZHI[(start + i) % 12]
        shen = SHIERSHEN[i]
        hours.append({"时辰": f"{zhi}时", "神": shen, "吉": shen in HUANGDAO})

    return {
        "date": d.isoformat(),
        "lunar": f"农历{lunar.getMonthInChinese()}月{lunar.getDayInChinese()}",
        "day_ganzhi": f"{lunar.getDayGan()}{day_zhi}",
        "month_zhi": f"{month_zhi}月",
        "jianchu": jc,
        "jianchu_note": JIANCHU_NOTE[jc],
        "is_yuepo": is_yuepo,
        "sansha_fang": f"{SANSHA[year_zhi]}方（{year_zhi}年三煞）",
        "hours": hours,
        "suitable_events": [e for e, r in EVENT_RULES.items() if jc in r["yi"]][:8],
    }


def recommend(event: str, start: date, days: int = 14) -> dict:
    """事项择日推荐：扫日期范围，按建除宜忌 + 月破标记给出吉日评分。"""
    rule = EVENT_RULES.get(event)
    if rule is None:
        raise ValueError(f"不支持的事项类型：{event}")
    rows = []
    for i in range(days):
        d = date.fromordinal(start.toordinal() + i)
        info = day_info(d)
        jc = info["jianchu"]
        if info["is_yuepo"]:
            score, verdict = 0, "月破日，大事勿用"
        elif jc in rule["yi"]:
            score, verdict = 90, f"{jc}日宜{event}"
        elif jc in rule["ji"]:
            score, verdict = 30, f"{jc}日忌{event}"
        else:
            score, verdict = 60, f"{jc}日平，可用"
        rows.append({**info, "score": score, "verdict": verdict})
    best = [r for r in rows if r["score"] >= 90][:8]
    return {
        "event": event,
        "rule_note": rule["note"],
        "best_days": [{"date": b["date"], "lunar": b["lunar"], "day_ganzhi": b["day_ganzhi"],
                        "jianchu": b["jianchu"], "hours_ji": [h["时辰"] for h in b["hours"] if h["吉"]][:4]} for b in best],
        "days": rows,
    }
