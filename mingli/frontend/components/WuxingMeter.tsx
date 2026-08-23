"use client";

import { WX_COLOR, wxEl } from "./wuxing";
import { useMeterGrow } from "@/lib/gsap";

/** 五行分布（demo .wx-bar-row）：横条 + 百分比，按占比降序。 */
export default function WuxingMeter({ counts }: { counts: Record<string, number> }) {
  const ref = useMeterGrow<HTMLDivElement>([counts]);
  const order = ["木", "火", "土", "金", "水"];
  const total = order.reduce((s, w) => s + (counts[w] ?? 0), 0) || 1;
  const max = Math.max(...order.map((w) => counts[w] ?? 0), 1);
  const rows = order
    .map((w) => ({ w, n: counts[w] ?? 0 }))
    .sort((a, b) => b.n - a.n);

  return (
    <div ref={ref} className="flex flex-col gap-[9px]">
      {rows.map(({ w, n }) => {
        const pct = Math.round((n / total) * 100);
        return (
          <div key={w} className="flex items-center gap-[10px] text-[0.78125rem]">
            <span className={`w-[26px] el-${wxEl(w)}-t text-center`} style={{ fontFamily: "var(--font-display)" }}>
              {w}
            </span>
            <div className="wuxing-bar-track">
              <div
                data-meter
                className="wuxing-bar-fill"
                style={{ width: `${Math.max((n / max) * 100, n > 0 ? 6 : 2)}%`, background: WX_COLOR[w] }}
              />
            </div>
            <span className="w-[32px] text-right text-[var(--ink-light)]">{pct}%</span>
          </div>
        );
      })}
    </div>
  );
}
