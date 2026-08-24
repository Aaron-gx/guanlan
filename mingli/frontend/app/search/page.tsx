"use client";

/** 站内搜索：人物档案 + 名人案例。 */

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";

interface SearchRow {
  q: string;
  persons: {
    id: number; name: string; gender: string; relation: string; bazi_chart_id: number | null; chart_count: number;
    experiences?: { year: number; domain: string; event: string }[];
  }[];
  cases: { id: number; name: string; name_en: string; category: string; day_master: string }[];
}

export default function SearchPage() {
  const { t } = useLocale();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<SearchRow | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!q.trim()) {
      setRows(null);
      return;
    }
    const id = setTimeout(() => {
      api
        .get<SearchRow>(`/api/search?q=${encodeURIComponent(q.trim())}`)
        .then(setRows)
        .catch((e) => setErr(String(e.message ?? e)));
    }, 250); // 防抖
    return () => clearTimeout(id);
  }, [q]);

  const empty = rows && !rows.persons.length && !rows.cases.length;

  return (
    <main className="max-w-[860px] mx-auto px-[var(--space-md)] md:px-[28px] pt-[32px] pb-[80px]">
      <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--ink)] m-0 mb-[16px]">{t("search.title")}</h1>

      <input
        className="field w-full text-[0.9375rem]"
        placeholder={t("search.placeholder")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label={t("search.placeholder")}
        autoFocus
      />

      {err && <div className="alert mt-[14px]" role="alert">{err}</div>}
      {empty && <div className="alert mt-[14px]">{t("search.empty")}</div>}

      {rows && rows.persons.length > 0 && (
        <section className="panel p-[16px_18px] mt-[16px]">
          <h3 className="!text-[0.875rem] font-display m-0 mb-[10px]">{t("search.persons")}（{rows.persons.length}）</h3>
          {rows.persons.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-[10px] py-[8px] border-b border-[var(--border-soft)] last:border-b-0">
              <div className="min-w-0">
                <Link href={`/profile?person=${p.id}`} className="no-underline font-display text-[0.9375rem]" style={{ color: "var(--brand)" }}>
                  {p.name}
                </Link>
                <span className="text-[0.75rem] text-[var(--ink-light)] ml-[8px]">
                  {p.gender === "male" ? "乾造" : "坤造"}{p.relation ? ` · ${p.relation}` : ""} · {p.chart_count} 张盘
                </span>
              </div>
              <div className="flex gap-[6px] shrink-0">
                {p.bazi_chart_id && (
                  <>
                    <Link href={`/chart/${p.bazi_chart_id}`} className="badge no-underline">命盘</Link>
                    <Link href={`/kline?chart_id=${p.bazi_chart_id}`} className="badge no-underline">K线</Link>
                  </>
                )}
                <Link href={`/verify?person=${p.id}`} className="badge no-underline">验证本</Link>
              </div>
              {p.experiences && p.experiences.length > 0 && (
                <ul className="m-0 p-0 ps-[4px] list-none w-full flex flex-col gap-[2px]">
                  {p.experiences.slice(0, 4).map((e, i) => (
                    <li key={i} className="text-[0.8125rem] text-[var(--ink-light)]">
                      <span className="data-mono">{e.year}</span> {e.domain} · {e.event}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}

      {rows && rows.cases.length > 0 && (
        <section className="panel p-[16px_18px] mt-[16px]">
          <h3 className="!text-[0.875rem] font-display m-0 mb-[10px]">{t("search.cases")}（{rows.cases.length}）</h3>
          {rows.cases.map((c) => (
            <Link key={c.id} href={`/cases/${c.id}`} className="flex items-center justify-between no-underline py-[8px] border-b border-[var(--border-soft)] last:border-b-0">
              <span className="text-[0.9375rem] text-[var(--ink)]">
                {c.name}
                <span className="text-[0.75rem] text-[var(--ink-light)] ml-[8px]">{c.name_en} · {c.day_master}主</span>
              </span>
              <span className="badge shrink-0">{c.category}</span>
            </Link>
          ))}
        </section>
      )}
    </main>
  );
}
