"use client";

/** 人生K线蜡烛图（纯 SVG 手绘，零图表库依赖）。

设计规范约束：
- 涨（吉年）= 实心墨绿 var(--brand)，跌（凶年）= var(--fire)（规范唯一警示色）；
- 网格线 var(--border-soft) 1px，无阴影、无动画；
- MA 线用中性色虚线（不占用五行色）；tooltip 为 HTML 层（绝对定位）。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { KLinePoint } from "@/lib/api";
import { calculateEMA, findCrossPoints, getTrendStatus } from "@/lib/ma";

interface Props {
  points: KLinePoint[];
  kind: "yearly" | "monthly" | "daily";
  height?: number;
  /** "今" 标线（年） */
  currentYear?: number;
  onPointClick?: (p: KLinePoint) => void;
}


const UP = "var(--brand)";
const DOWN = "var(--fire)";

export default function KLineChart({ points, kind, height = 360, currentYear, onPointClick }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(960);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth || 960);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const pad = { left: 34, right: 12, top: 20, bottom: 28 };
  const plotW = Math.max(120, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;

  const n = points.length;
  const slot = n > 0 ? plotW / n : plotW;
  const candleW = Math.min(14, Math.max(2, slot * 0.62));
  const x = (i: number) => pad.left + slot * (i + 0.5);
  const y = (v: number) => pad.top + plotH * (1 - v / 100);

  const zones = useMemo<{ name: string; i0: number; i1: number }[]>(() => {
    const out: { name: string; i0: number; i1: number }[] = [];
    points.forEach((p, i) => {
      const last = out[out.length - 1];
      if (last && last.name === p.daYun) {
        last.i1 = i;
      } else {
        out.push({ name: p.daYun, i0: i, i1: i });
      }
    });
    return out;
  }, [points]);

  const maPolylines = useMemo(() => {
    const build = (key: "ma5" | "ma10") => {
      const segs: string[][] = [];
      let cur: string[] = [];
      points.forEach((p, i) => {
        const v = p[key];
        if (v == null) {
          if (cur.length > 1) segs.push(cur);
          cur = [];
        } else {
          cur.push(`${x(i).toFixed(1)},${y(v).toFixed(1)}`);
        }
      });
      if (cur.length > 1) segs.push(cur);
      return segs;
    };
    return { ma5: build("ma5"), ma10: build("ma10") };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, width, height]);

  // 技术指标：EMA10 / 金叉死叉 / 趋势信号（需 ma10 才有意义，仅年度图）
  const indicators = useMemo(() => {
    const closes = points.map((p) => p.close as number | null);
    const ema10 = calculateEMA(closes, 10);
    const fast = points.map((p) => p.ma5 ?? null);
    const slow = points.map((p) => p.ma10 ?? null);
    const crosses = slow.some((v) => v != null) ? findCrossPoints(fast, slow) : [];
    const lastIdx = points.length - 1;
    const trend = getTrendStatus(fast[lastIdx] ?? null, slow[lastIdx] ?? null);
    const emaSegs: string[][] = [];
    let cur: string[] = [];
    ema10.forEach((v, i) => {
      if (v == null) {
        if (cur.length > 1) emaSegs.push(cur);
        cur = [];
      } else {
        cur.push(`${x(i).toFixed(1)},${y(v).toFixed(1)}`);
      }
    });
    if (cur.length > 1) emaSegs.push(cur);
    return { emaSegs, crosses, trend };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, width, height]);

  if (!n) {
    return (
      <div className="text-[0.8125rem] text-[var(--ink-light)] py-[40px] text-center">暂无数据</div>
    );
  }

  const maxIdx = points.reduce((m, p, i) => (p.high > points[m].high ? i : m), 0);
  const minIdx = points.reduce((m, p, i) => (p.low < points[m].low ? i : m), 0);
  const activePoint = active != null ? points[active] : null;

  const tickEvery = Math.max(1, Math.ceil(n / 12));

  return (
    <div ref={wrapRef} className="relative w-full" style={{ fontFamily: "var(--font-body)" }}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={kind === "yearly" ? "人生流年K线图" : kind === "monthly" ? "流月K线图" : "流日K线图"}
      >
        {/* 大运分区底色（交替） */}
        {zones.map((z, i) =>
          i % 2 === 0 ? (
            <rect
              key={`zone-${z.name}-${z.i0}`}
              x={pad.left + slot * z.i0}
              y={pad.top}
              width={slot * (z.i1 - z.i0 + 1)}
              height={plotH}
              fill="var(--brand-light)"
              opacity={0.45}
            />
          ) : null
        )}

        {/* 网格 + Y 轴刻度 */}
        {[0, 20, 40, 60, 80, 100].map((v) => (
          <g key={`g-${v}`}>
            <line x1={pad.left} x2={width - pad.right} y1={y(v)} y2={y(v)} stroke="var(--border-soft)" strokeWidth={1} />
            <text x={pad.left - 6} y={y(v) + 3} textAnchor="end" fontSize={10} fill="var(--ink-light)" className="data-mono">
              {v}
            </text>
          </g>
        ))}

        {/* 大运分界线与名称 */}
        {zones.map((z) => (
          <g key={`dl-${z.name}-${z.i0}`}>
            <line x1={x(z.i0)} x2={x(z.i0)} y1={pad.top} y2={pad.top + plotH} stroke="var(--border)" strokeWidth={1} strokeDasharray="3 3" />
            <text x={x(z.i0) + 3} y={pad.top - 6} fontSize={10} fill="var(--ink-light)">
              {z.name}
            </text>
          </g>
        ))}

        {/* 今 标线 */}
        {kind === "yearly" && currentYear != null && (
          (() => {
            const iNow = points.findIndex((p) => p.year === currentYear);
            return iNow >= 0 ? (
              <g>
                <line x1={x(iNow)} x2={x(iNow)} y1={pad.top} y2={pad.top + plotH} stroke="var(--ink)" strokeWidth={1} />
                <text x={x(iNow) + 3} y={pad.top + plotH + 12} fontSize={10} fill="var(--ink)">
                  今
                </text>
              </g>
            ) : null;
          })()
        )}

        {/* EMA10（收盘价指数平滑） */}
        {indicators.emaSegs.map((seg, i) => (
          <polyline key={`ema10-${i}`} points={seg.join(" ")} fill="none" stroke="var(--ink-light)" strokeWidth={1} strokeDasharray="1 4" opacity={0.7} />
        ))}

        {/* 金叉/死叉标记（快线上穿/下穿慢线） */}
        {indicators.crosses.map((c) => {
          const p = points[c.index];
          const isGolden = c.type === "golden";
          const cy = isGolden ? y(p.low) + 14 : y(p.high) - 14;
          const color = isGolden ? "var(--brand)" : "var(--fire)";
          const dir = isGolden ? 1 : -1; // ▲ / ▼
          return (
            <g key={`cross-${c.index}`} pointerEvents="none">
              <path
                d={`M ${x(c.index)} ${cy + 5 * dir} l 4.5 ${-7 * dir} l -9 0 Z`}
                fill={color}
              />
            </g>
          );
        })}

        {/* MA 折线 */}
        {maPolylines.ma5.map((seg, i) => (
          <polyline key={`ma5-${i}`} points={seg.join(" ")} fill="none" stroke="var(--brand-dark)" strokeWidth={1} strokeDasharray="5 3" opacity={0.85} />
        ))}
        {maPolylines.ma10.map((seg, i) => (
          <polyline key={`ma10-${i}`} points={seg.join(" ")} fill="none" stroke="var(--ink-light)" strokeWidth={1} strokeDasharray="2 3" opacity={0.8} />
        ))}

        {/* 蜡烛 */}
        {points.map((p, i) => {
          const up = p.close >= p.open;
          const color = up ? UP : DOWN;
          const yo = y(p.open);
          const yc = y(p.close);
          const bodyTop = Math.min(yo, yc);
          const bodyH = Math.max(2, Math.abs(yc - yo));
          return (
            <g
              key={p.label ?? `${p.year}${p.month != null ? `-${p.month}` : ""}`}
              tabIndex={0}
              role="img"
              aria-label={`${p.label ?? p.year}年 ${p.ganZhi} 评分${p.score} ${p.reason}`}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onClick={() => onPointClick?.(p)}
              style={{ cursor: onPointClick ? "pointer" : "default", outline: "none" }}
            >
              {/* 命中区加宽便于悬停 */}
              <rect x={x(i) - slot / 2} y={pad.top} width={slot} height={plotH} fill="transparent" />
              <line x1={x(i)} x2={x(i)} y1={y(p.high)} y2={y(p.low)} stroke={color} strokeWidth={1} />
              <rect
                x={x(i) - candleW / 2}
                y={bodyTop}
                width={candleW}
                height={bodyH}
                fill={up ? color : "var(--panel)"}
                stroke={color}
                strokeWidth={1}
                rx={1}
              />
              {active === i && (
                <rect
                  x={x(i) - slot / 2}
                  y={pad.top}
                  width={slot}
                  height={plotH}
                  fill="var(--brand-light)"
                  opacity={0.6}
                  pointerEvents="none"
                />
              )}
            </g>
          );
        })}

        {/* 峰谷标记 */}
        <circle cx={x(maxIdx)} cy={y(points[maxIdx].high) - 6} r={3} fill="var(--brand)" />
        <text x={x(maxIdx)} y={y(points[maxIdx].high) - 10} textAnchor="middle" fontSize={10} fill="var(--brand)" className="data-mono">
          {points[maxIdx].score}
        </text>
        <circle cx={x(minIdx)} cy={y(points[minIdx].low) + 6} r={3} fill="var(--fire)" />
        <text x={x(minIdx)} y={y(points[minIdx].low) + 16} textAnchor="middle" fontSize={10} fill="var(--fire)" className="data-mono">
          {points[minIdx].score}
        </text>

        {/* X 轴刻度 */}
        {points.map((p, i) =>
          i % tickEvery === 0 ? (
            <text key={`x-${i}`} x={x(i)} y={height - 8} textAnchor="middle" fontSize={10} fill="var(--ink-light)" className="data-mono">
              {kind === "yearly" ? p.year : kind === "monthly" ? (p.label ?? "").slice(2) : (p.label ?? "")}
            </text>
          ) : null
        )}
      </svg>

      {/* 图例 */}
      <div className="flex flex-wrap gap-[14px] text-[0.75rem] text-[var(--ink-light)] mt-[6px] px-[34px]">
        <span className="inline-flex items-center gap-[5px]">
          <span className="inline-block w-[10px] h-[10px] rounded-[1px]" style={{ background: UP }} /> 吉年（收≥开）
        </span>
        <span className="inline-flex items-center gap-[5px]">
          <span className="inline-block w-[10px] h-[10px] rounded-[1px] border" style={{ borderColor: DOWN, background: "var(--panel)" }} /> 凶年（收＜开）
        </span>
        <span className="inline-flex items-center gap-[5px]">
          <svg width="18" height="4"><line x1="0" y1="2" x2="18" y2="2" stroke="var(--brand-dark)" strokeWidth="1.5" strokeDasharray="5 3" /></svg> MA5
        </span>
        <span className="inline-flex items-center gap-[5px]">
          <svg width="18" height="4"><line x1="0" y1="2" x2="18" y2="2" stroke="var(--ink-light)" strokeWidth="1.5" strokeDasharray="2 3" /></svg> MA10
        </span>
        <span className="inline-flex items-center gap-[5px]">
          <svg width="18" height="4"><line x1="0" y1="2" x2="18" y2="2" stroke="var(--ink-light)" strokeWidth="1.5" strokeDasharray="1 4" /></svg> EMA10
        </span>
        <span
          className="badge"
          style={
            indicators.trend.state === "bullish"
              ? { background: "var(--brand-light)", color: "var(--brand)", borderColor: "transparent" }
              : indicators.trend.state === "bearish"
                ? { background: "var(--fire-bg)", color: "var(--fire)", borderColor: "transparent" }
                : undefined
          }
        >
          {indicators.trend.label}
        </span>
        <span>悬停/Tab 查看每年详情</span>
      </div>

      {/* Tooltip（HTML 层） */}
      {activePoint && (
        <div
          className="absolute z-10 panel p-[10px_12px] text-[0.75rem] leading-[1.7] w-[240px]"
          style={{
            left: Math.min(Math.max(8, x(active ?? 0) - 120), Math.max(8, width - 250)),
            top: 8,
            border: "1px solid var(--border)",
          }}
          role="status"
        >
          <div className="flex items-baseline justify-between">
            <strong style={{ fontFamily: "var(--font-display)" }}>
              {activePoint.label ?? `${activePoint.year}年`}
            </strong>
            <span className="data-mono">{activePoint.ganZhi}</span>
          </div>
          <div className="text-[var(--ink-light)]">
            {kind === "yearly" ? `虚岁 ${activePoint.age} · ` : kind === "daily" ? "" : ""}
            {activePoint.daYun}运
            {"quality" in activePoint && (activePoint as { quality?: string }).quality
              ? ` · ${(activePoint as { quality?: string }).quality}`
              : ""}
          </div>
          <div className="grid grid-cols-4 gap-[4px] mt-[4px] text-center">
            {(["open", "close", "high", "low"] as const).map((k) => (
              <div key={k}>
                <div className="text-[var(--ink-light)] text-[0.6875rem]">
                  {k === "open" ? "开" : k === "close" ? "收" : k === "high" ? "高" : "低"}
                </div>
                <div className="data-mono">{activePoint[k]}</div>
              </div>
            ))}
          </div>
          <div className="mt-[4px]">
            评分 <span className="data-mono font-bold">{activePoint.score}</span>
            {activePoint.source === "ai" && <span className="tag ml-[4px]">AI</span>}
          </div>
          <div className="text-[var(--ink-light)] mt-[2px]">{activePoint.reason}</div>
        </div>
      )}
    </div>
  );
}
