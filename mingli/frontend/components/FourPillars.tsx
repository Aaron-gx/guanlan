"use client";

import { ganWx, zhiWx, wxEl, WX_COLOR } from "./wuxing";
import { usePillarReveal } from "@/lib/gsap";

interface Props {
  pillars: Record<"年" | "月" | "日" | "时", string>;
  shishen: Record<string, string>;
  canggan: Record<string, string[]>;
  nayin: Record<string, string>;
  xunkong: { 年柱: string; 日柱: string };
  shensha: Record<string, Record<string, unknown>>;
  /** 日主注解条（demo .rizhu-note），由页面基于 reading 组装 */
  note?: string;
}

/** 四柱盘（demo .four-pillars 表格）：干支跨列对齐，五行五色标注。 */
export default function FourPillars({ pillars, shishen, canggan, nayin, xunkong, shensha, note }: Props) {
  const ref = usePillarReveal<HTMLDivElement>();
  const cols = (["年", "月", "日", "时"] as const).map((k) => {
    const gz = pillars[k];
    const shen = shensha[`${k}支`] ?? {};
    const tags: string[] = [];
    if (k === "日") {
      const rigan = shensha["日干"] ?? {};
      if (Array.isArray(rigan["天乙贵人"]) && (rigan["天乙贵人"] as string[]).length) tags.push("天乙贵人");
      if (rigan["文昌"]) tags.push("文昌");
      if (rigan["羊刃"]) tags.push("羊刃");
    }
    for (const name of ["将星", "桃花", "驿马", "华盖"] as const) {
      if (shen[name]) tags.push(name);
    }
    return {
      key: k,
      gan: gz[0],
      zhi: gz[1],
      ganTen: k === "日" ? "日主" : (shishen[`${k}干`] ?? ""),
      hides: canggan[`${k}支`] ?? [],
      nayin: nayin[k] ?? "",
      xunkong: k === "年" ? xunkong.年柱 : k === "日" ? xunkong.日柱 : "",
      isDay: k === "日",
      tags,
    };
  });

  return (
    <div ref={ref}>
      <div className="overflow-x-auto">
        <table className="four-pillars w-full border-collapse min-w-[520px]">
          <thead>
            <tr>
              <th className="text-left" style={{ width: 74 }} />
              {cols.map((c) => (
                <th key={c.key} className="text-[0.75rem] text-[var(--ink-light)] font-medium text-center pb-[10px] tracking-[1px]">
                  {c.key}柱
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* 天干 */}
            <tr>
              <td className="text-left text-[var(--ink-light)] text-[0.78125rem] whitespace-nowrap">天干</td>
              {cols.map((c) => (
                <td key={c.key} data-pillar className="text-center py-[12px] px-[6px]">
                  <span
                    className={`gz-wrap el-${wxEl(ganWx(c.gan))}`}
                    style={c.isDay ? { fontWeight: 700, boxShadow: "0 0 0 1px var(--brand)" } : undefined}
                  >
                    {c.gan}
                  </span>
                </td>
              ))}
            </tr>
            {/* 天干十神 */}
            <tr>
              <td className="text-left text-[var(--ink-light)] text-[0.78125rem] whitespace-nowrap border-t border-[var(--border-soft)]">十神</td>
              {cols.map((c) => (
                <td key={c.key} className="text-center py-[9px] px-[6px] border-t border-[var(--border-soft)] text-[0.875rem]">
                  {c.isDay ? (
                    <span className="text-[var(--brand)] font-semibold">日主</span>
                  ) : (
                    <span className={`el-${wxEl(ganWx(c.gan))}-t`}>{c.ganTen || "—"}</span>
                  )}
                </td>
              ))}
            </tr>
            {/* 地支 */}
            <tr>
              <td className="text-left text-[var(--ink-light)] text-[0.78125rem] whitespace-nowrap">地支</td>
              {cols.map((c) => (
                <td key={c.key} data-pillar className="text-center py-[12px] px-[6px]">
                  <span className={`gz-wrap el-${wxEl(zhiWx(c.zhi))}`}>{c.zhi}</span>
                </td>
              ))}
            </tr>
            {/* 藏干 */}
            <tr>
              <td className="text-left text-[var(--ink-light)] text-[0.78125rem] whitespace-nowrap border-t border-[var(--border-soft)]">藏干</td>
              {cols.map((c) => (
                <td key={c.key} className="text-center py-[9px] px-[6px] border-t border-[var(--border-soft)] text-[0.71875rem] text-[var(--ink-light)]">
                  {c.hides.length ? (
                    c.hides.map((h, i) => (
                      <span key={i} className="mr-[3px] inline-block" style={{ color: WX_COLOR[ganWx(h)] }}>{h}</span>
                    ))
                  ) : (
                    <span className="opacity-50">—</span>
                  )}
                </td>
              ))}
            </tr>
            {/* 纳音 / 空亡 */}
            <tr>
              <td className="text-left text-[var(--ink-light)] text-[0.78125rem] whitespace-nowrap border-t border-[var(--border-soft)]">纳音</td>
              {cols.map((c) => (
                <td key={c.key} className="text-center py-[9px] px-[6px] border-t border-[var(--border-soft)] text-[0.75rem] text-[var(--ink-light)]">
                  {c.nayin}
                  {c.xunkong && <div className="mt-[2px] text-[0.6875rem] opacity-80">空亡 {c.xunkong}</div>}
                </td>
              ))}
            </tr>
            {/* 神煞 */}
            <tr>
              <td className="text-left text-[var(--ink-light)] text-[0.78125rem] whitespace-nowrap border-t border-[var(--border-soft)]">神煞</td>
              {cols.map((c) => (
                <td key={c.key} className="text-center py-[9px] px-[6px] border-t border-[var(--border-soft)] text-[0.71875rem] text-[var(--ink-light)]">
                  {c.tags.length ? c.tags.map((t) => <span key={t} className="shensha-tag">{t}</span>) : <span className="opacity-50">—</span>}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {note && (
        <div className="mt-[12px] text-[0.78125rem] text-[var(--ink-light)] bg-[var(--brand-light)] rounded-[6px] px-[12px] py-[8px] leading-[1.7]">
          {note}
        </div>
      )}
    </div>
  );
}
