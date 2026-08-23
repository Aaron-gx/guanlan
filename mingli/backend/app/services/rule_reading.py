"""轻规则报告（P0 离线解读，三件套 + 五行生活参考）。

边界（对应《架构评估与修正建议》决策 3）：
- 只出确定性或明确标注为「粗筛」的内容；
- 病药、格局成败、用神六维、应期信号链等深度判断不在此层，
  UI 必须明确标注「需 AI 深读」；
- 每条都带 source 与 confidence 字段，不把粗筛包装成确定结论。
"""
from __future__ import annotations

from ..engines.bazi import mingli_rules

# 调候用神的白话注解（穷通宝鉴口径，保守措辞）
TIAOHOU_NOTE = (
    "调候为「穷通宝鉴」口径：先看寒暖燥湿是否失衡，再取救命的字。"
    "它是用神六维中的一维，不能单独定喜忌。"
)

WUXING_LIFE: dict[str, dict] = {
    "木": {
        "方位": "东",
        "颜色": "青绿",
        "环境": "草木繁茂之地、书房宜近绿植",
        "意象": "生长、拓展、教育、出版",
    },
    "火": {
        "方位": "南",
        "颜色": "红紫",
        "环境": "向阳、明亮、采光好的空间",
        "意象": "表达、传播、热情、能源",
    },
    "土": {
        "方位": "本地/中央",
        "颜色": "黄棕",
        "环境": "安稳、厚实、靠山之处",
        "意象": "信用、积累、地产、农业",
    },
    "金": {
        "方位": "西",
        "颜色": "白银",
        "环境": "整洁、收敛、金属质感",
        "意象": "决断、规则、金融、机械",
    },
    "水": {
        "方位": "北",
        "颜色": "蓝黑",
        "环境": "近水、流动、通风",
        "意象": "智慧、流动、贸易、沟通",
    },
}

from ..engines.bazi.bazi_engine import GAN_WUXING, ZHI_WUXING  # noqa: F401（供 _wuxing_counts 使用）


def _wuxing_counts(chart: dict) -> dict[str, int]:
    """统计四柱天干地支的五行分布（干支各计 1）。"""
    counts = {"金": 0, "木": 0, "水": 0, "火": 0, "土": 0}
    for gz in chart["四柱"].values():
        counts[GAN_WUXING[gz[0]]] += 1
        counts[ZHI_WUXING[gz[1]]] += 1
    return counts


def build_rule_reading(chart_outer: dict) -> dict:
    """标准盘面外壳 → 轻规则报告 JSON。"""
    pan = chart_outer["chart"]
    ri_gan = pan["四柱"]["日"][0]
    yue_zhi = pan["四柱"]["月"][1]

    # ① 调候（穷通宝鉴 120 格）
    tiaohou = mingli_rules.tiao_hou_yongshen(ri_gan, yue_zhi)

    # ② 旺衰四项（粗筛）
    wangshuai = pan["旺衰四项"]
    score = sum([wangshuai["得令"], wangshuai["得地"], wangshuai["得生"], wangshuai["得助"]])
    tendency = {0: "明显偏弱倾向", 1: "偏弱倾向", 2: "倾向不明（中和附近）", 3: "偏强倾向", 4: "明显偏强倾向"}[score]

    # ③ 月令定格（子平真诠口径，未判成败）
    ge = pan["月令定格"]

    # ④ 五行分布 + 生活参考
    counts = _wuxing_counts(pan)
    ri_wx = wangshuai["日主五行"]
    # 喜忌只给「民俗参考」级提示：生我(印)与同我为扶，克我泄我为我耗——此处不越界断喜用
    life = {wx: WUXING_LIFE[wx] for wx in ("金", "木", "水", "火", "土")}

    return {
        "source": "rule",
        "ri_gan": ri_gan,
        "ri_wuxing": ri_wx,
        "tiaohou": {
            "yongshen": tiaohou,
            "note": TIAOHOU_NOTE,
            "confidence": "deterministic-table",
            "source": "穷通宝鉴调候表（mingli_rules.TIAO_HOU）",
        },
        "wangshuai": {
            **wangshuai,
            "tendency": tendency,
            "confidence": "coarse-filter",
            "note": "四项粗筛仅计有无、不计权重与刑冲合化的削弱，"
            "最终身强身弱需复核根气与大运，属 AI 深读范畴",
        },
        "geju": {
            **ge,
            "confidence": "deterministic-basic",
            "note": "月令定格只定基础格，格局成败救应（如正官格逢伤官）需 AI 深读",
        },
        "wuxing_counts": counts,
        "wuxing_life": {
            "confidence": "folk-reference",
            "note": "传统民俗趋避习惯，非科学论断、不保证效果，仅作意象参考",
            "detail": life,
        },
        "needs_ai": [
            "格局成败与层次",
            "病药定位",
            "用神六维一致性",
            "大运流年应期信号链",
            "分领域深度解读（事业/财富/婚恋/身心）",
        ],
        "disclaimer": (
            "本报告由确定性规则生成，仅供传统命理文化研究与自我观察参考，"
            "不构成医疗、法律、投资建议；不做宿命断语。重大决策请以现实依据为准。"
        ),
    }
