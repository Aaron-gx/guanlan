"use client";

import { useState } from "react";
import { ganWx, zhiWx, wxVar } from "./wuxing";
import type { DayunItem } from "@/lib/api";

/** 大运流年时间轴（demo .dayun-track）：横向 10 年一格，当前大运实心墨绿高亮，点击切换选中并展开明细。 */
export default function DayunTimeline({
  dayun,
  qiyunYear,
  birthYear,
}: {
  dayun: DayunItem[];
  qiyunYear: number;
  birthYear: number;
}) {
  const currentYear = new Date().getFullYear();
  const curIndex = dayun.findIndex((d) => currentYear >= d.起 && currentYear <= d.止);
  const [sel, setSel] = useState(curIndex >= 0 ? curIndex : 0);
  const d = dayun[sel];
  const gan = d?.干支[0] ?? "";
  const zhi = d?.干支[1] ?? "";
  const ageFrom = birthYear > 0 ? d.起 - birthYear : d.起;
  const ageTo = birthYear > 0 ? d.止 - birthYear : d.止;
  const isCur = (i: number) => i === curIndex;

  return (
    <div>
      <div className="overflow-x-auto pb-[8px]">
        <div className="flex gap-[10px] min-w-max">
          {dayun.map((item, i) => {
            const from = birthYear > 0 ? item.起 - birthYear : item.起;
            const to = birthYear > 0 ? item.止 - birthYear : item.止;
            const gzGan = item.干支[0];
            const gzZhi = item.干支[1];
            const cur = isCur(i);
            const active = i === sel;
            return (
              <div
                key={i}
                role="button"
                tabIndex={0}
                aria-pressed={active}
                onClick={() => setSel(i)}
                onKeyDown={(e) => e.key === "Enter" && setSel(i)}
                className={`dy-item${cur ? " cur" : ""}`}
                style={!cur && active ? { background: "var(--brand-light)", borderColor: "var(--brand)" } : undefined}
              >
                <div className="dy-age text-[0.75rem] text-[var(--ink-light)]">{from}–{to}</div>
                <div className="dy-gz text-[1rem] font-semibold my-[4px]" style={{ fontFamily: "var(--font-display)" }}>
                  <span style={{ color: cur ? undefined : wxVar(ganWx(gzGan)) }}>{gzGan}</span>
                  <span style={{ color: cur ? undefined : wxVar(zhiWx(gzZhi)) }}>{gzZhi}</span>
                </div>
                <div className="dy-year text-[0.71875rem] text-[var(--ink-light)]">
                  {item.起}{cur ? " · 当前" : ""}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {d && (
        <div className="mt-[14px] bg-[var(--brand-light)] rounded-[8px] px-[16px] py-[12px] text-[0.8125rem] leading-[1.7]">
          <b className="text-[var(--brand)]">{d.干支}（{ageFrom}–{ageTo} 岁，{d.起}–{d.止}）</b>
          {' '}· {gan}{ganWx(gan)}{zhi}{zhiWx(zhi)}大运。该步大运与命局的刑冲合害关系属
          <span className="text-[var(--fire)]">「需 AI 深读」</span>范围，此处仅展示区间与干支五行，不给出结论性判断。
        </div>
      )}
    </div>
  );
}
