/** K线技术指标（移植自 life-kline utils/movingAverage.ts）：EMA / 金叉死叉 / 趋势信号。 */

import type { KLinePoint } from "@/lib/api";

/** 指数移动平均：seed = 前 period 个的 SMA，multiplier = 2/(period+1)。 */
export function calculateEMA(values: (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  const nums = values.map((v) => (v == null ? null : v));
  let seedSum = 0;
  let seedCount = 0;
  for (let i = 0; i < nums.length; i++) {
    if (nums[i] == null) continue;
    seedSum += nums[i] as number;
    seedCount++;
    if (seedCount === period) {
      out[i] = round1(seedSum / period);
      // 继续向后用 EMA 递推
      const k = 2 / (period + 1);
      for (let j = i + 1; j < nums.length; j++) {
        if (nums[j] == null) {
          out[j] = null;
          continue;
        }
        const prev = out[j - 1];
        out[j] = round1(prev == null ? (nums[j] as number) : (nums[j] as number) * k + prev * (1 - k));
      }
      break;
    }
  }
  return out;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export interface CrossPoint {
  index: number;
  type: "golden" | "death"; // 金叉：快线上穿慢线；死叉：快线下穿慢线
}

/** 检测快线/慢线交叉点（任一为 null 的段跳过）。 */
export function findCrossPoints(fast: (number | null)[], slow: (number | null)[]): CrossPoint[] {
  const crosses: CrossPoint[] = [];
  for (let i = 1; i < fast.length; i++) {
    const f0 = fast[i - 1], f1 = fast[i], s0 = slow[i - 1], s1 = slow[i];
    if (f0 == null || f1 == null || s0 == null || s1 == null) continue;
    if (f0 <= s0 && f1 > s1) crosses.push({ index: i, type: "golden" });
    else if (f0 >= s0 && f1 < s1) crosses.push({ index: i, type: "death" });
  }
  return crosses;
}

export interface TrendStatus {
  state: "bullish" | "bearish" | "neutral";
  label: string; // 中文信号
  strength: "strong" | "normal";
}

/** 末位 MA 快慢线相对位置 + 距离 → 趋势状态。 */
export function getTrendStatus(fast: number | null, slow: number | null): TrendStatus {
  if (fast == null || slow == null) return { state: "neutral", label: "样本不足", strength: "normal" };
  const gap = fast - slow;
  const rel = Math.abs(gap) / Math.max(1, slow);
  if (gap > 0) {
    return rel > 0.06
      ? { state: "bullish", label: "强势上行", strength: "strong" }
      : { state: "bullish", label: "上行", strength: "normal" };
  }
  if (gap < 0) {
    return rel > 0.06
      ? { state: "bearish", label: "弱势下行", strength: "strong" }
      : { state: "bearish", label: "下行", strength: "normal" };
  }
  return { state: "neutral", label: "均衡", strength: "normal" };
}

/** 从K线点列取 ma5/ma10（月度只有 ma5 时退化）。 */
export function maSeries(points: KLinePoint[]): { fast: (number | null)[]; slow: (number | null)[] } {
  return {
    fast: points.map((p) => p.ma5 ?? null),
    slow: points.map((p) => p.ma10 ?? null),
  };
}
