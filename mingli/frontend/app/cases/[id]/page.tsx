"use client";

/** 案例详情：四柱 / 大运摘要 / K线峰谷 / 与我的盘对比。 */

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { api, ApiError, CelebrityCaseItem, Person, SimilarCasesResponse } from "@/lib/api";
import { ganWx, zhiWx, WX_COLOR } from "@/components/wuxing";
import { useLocale } from "@/lib/i18n";

interface CaseDetail extends CelebrityCaseItem {
  chart_digest?: {
    日主?: string;
    日主五行?: string;
    十神?: Record<string, string>;
    大运?: { 干支: string; 起: number; 止: number }[];
    engine_name?: string;
    engine_version?: string;
  };
  kline_summary?: {
    best_years: { age: number; year: number; ganZhi: string; score: number; reason: string }[];
    worst_years: { age: number; year: number; ganZhi: string; score: number; reason: string }[];
    avg_score: number;
    theme: string;
    policy_version: string;
  };
  analysis?: Record<string, unknown> | null;
  analysis_version?: number;
}

const ANALYSIS_SECTIONS: [string, string, string][] = [
  ["summary", "命局总评", "summaryScore"],
  ["personality", "性格风格", "personalityScore"],
  ["career", "事业模式", "careerScore"],
  ["wealth", "财富格局", "wealthScore"],
  ["marriage", "婚恋家庭", "marriageScore"],
  ["health", "身心倾向", "healthScore"],
];

export default function CaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [item, setItem] = useState<CaseDetail | null>(null);
  const [err, setErr] = useState("");

  // 与我的盘对比
  const [myCharts, setMyCharts] = useState<{ person: string; chart_id: number }[]>([]);
  const [pickedChart, setPickedChart] = useState<number | null>(null);
  const [simResult, setSimResult] = useState<SimilarCasesResponse | null>(null);

  useEffect(() => {
    api
      .get<CaseDetail>(`/api/cases/${id}`)
      .then(setItem)
      .catch((e) => setErr(String(e.message ?? e)));
  }, [id]);

  useEffect(() => {
    api
      .get<Person[]>("/api/person")
      .then(async (persons) => {
        const rows: { person: string; chart_id: number }[] = [];
        for (const p of persons) {
          const charts = await api.get<{ id: number; system: string }[]>(`/api/chart/person/${p.id}/all`);
          const bazi = charts.find((c) => c.system === "bazi");
          if (bazi) rows.push({ person: p.name, chart_id: bazi.id });
        }
        setMyCharts(rows);
        if (rows.length) setPickedChart(rows[0].chart_id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (pickedChart == null) return;
    setSimResult(null);
    api
      .get<SimilarCasesResponse>(`/api/cases/similar/${pickedChart}`)
      .then(setSimResult)
      .catch(() => {});
  }, [pickedChart]);

  const mySim = useMemo(
    () => simResult?.matches.find((m) => m.id === Number(id))?.similarity ?? null,
    [simResult, id]
  );

  // AI 全量分析（版本化缓存）
  const [analysis, setAnalysis] = useState<Record<string, unknown> | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisErr, setAnalysisErr] = useState("");
  const { t } = useLocale();

  useEffect(() => {
    setAnalysis((item as { analysis?: Record<string, unknown> | null } | null)?.analysis ?? null);
  }, [item]);

  async function runAnalysis(force = false) {
    setAnalyzing(true);
    setAnalysisErr("");
    try {
      const r = await api.post<Record<string, unknown>>(`/api/cases/${id}/analyze`, { force });
      setAnalysis(r);
    } catch (e) {
      setAnalysisErr(e instanceof ApiError ? e.message : String(e));
    } finally {
      setAnalyzing(false);
    }
  }

  if (err) {
    return (
      <main className="max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] pt-[32px]">
        <div className="alert" role="alert">{err}</div>
        <Link href="/cases" className="no-underline text-[0.875rem]" style={{ color: "var(--brand)" }}>← 返回案例库</Link>
      </main>
    );
  }
  if (!item) {
    return <main className="max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] pt-[32px] text-[0.875rem] text-[var(--ink-light)]">案例读取中…</main>;
  }

  const pillars = item.four_pillars ?? {};
  const shishen = item.chart_digest?.十神 ?? {};
  const dayun = item.chart_digest?.大运 ?? [];
  const ks = item.kline_summary;

  return (
    <main className="max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] pt-[32px] pb-[80px]">
      <Link href="/cases" className="no-underline text-[0.8125rem]" style={{ color: "var(--brand)" }}>← 案例库</Link>

      <div className="flex flex-wrap items-end justify-between gap-[10px] mt-[10px] mb-[18px]">
        <div>
          <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--ink)] m-0">{item.name}</h1>
          <p className="m-0 mt-[4px] text-[0.8125rem] text-[var(--ink-light)]">
            {item.name_en} · {item.birth_date.slice(0, 10)} · {item.birth_place} ·{" "}
            {item.gender === "female" ? "坤造" : "乾造"}
          </p>
        </div>
        <span className="badge">{item.category}</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[1fr_300px] gap-[20px] items-start">
        <div className="flex flex-col gap-[16px] min-w-0">
          {/* 四柱 */}
          <section className="panel p-[18px_20px]">
            <div className="flex items-baseline justify-between mb-[10px]">
              <h3 className="!text-[0.9375rem] font-display m-0">四柱</h3>
              <span className="text-[0.75rem] text-[var(--ink-light)]">
                {item.chart_digest?.engine_name} {item.chart_digest?.engine_version} · 真太阳时口径
              </span>
            </div>
            <div className="grid grid-cols-4 gap-[8px] max-w-[520px]">
              {(["年", "月", "日", "时"] as const).map((k) => {
                const gz = pillars[k] ?? "";
                if (!gz) return null;
                return (
                  <div key={k} className="rounded-[6px] border border-[var(--border)] p-[10px] text-center">
                    <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">{k}柱</div>
                    <div className="gz-wrap" style={{ fontSize: "1.375rem" }}>
                      <b style={{ color: WX_COLOR[ganWx(gz[0])] }}>{gz[0]}</b>
                      <b style={{ color: WX_COLOR[zhiWx(gz[1])] }}>{gz[1]}</b>
                    </div>
                    <div className="text-[0.6875rem] mt-[4px]">
                      {k === "日" ? "日主" : shishen[`${k}干`] ?? ""}
                    </div>
                  </div>
                );
              })}
            </div>
            {dayun.length > 0 && (
              <div className="mt-[12px] text-[0.8125rem]">
                <span className="text-[var(--ink-light)]">大运：</span>
                {dayun.map((d) => (
                  <span key={d.干支} className="data-mono mr-[10px]">
                    {d.干支}（{d.起}–{d.止}）
                  </span>
                ))}
                {item.chart_digest && (item.chart_digest.大运?.length ?? 0) > 4 && <span className="text-[var(--ink-light)]">…</span>}
              </div>
            )}
          </section>

          {/* 简介 */}
          <section className="panel p-[18px_20px]">
            <h3 className="!text-[0.9375rem] font-display m-0 mb-[8px]">案例说明</h3>
            <p className="m-0 text-[0.875rem] leading-[1.9]">{item.description}</p>
            {item.tags.length > 0 && (
              <div className="flex flex-wrap gap-[6px] mt-[10px]">
                {item.tags.map((t) => (
                  <span key={t} className="tag">{t}</span>
                ))}
              </div>
            )}
          </section>

          {/* AI 全量分析 */}
          <section className="panel p-[18px_20px]">
            <div className="flex flex-wrap items-center gap-[8px] mb-[10px]">
              <h3 className="!text-[0.9375rem] font-display m-0">{t("cases.analyze")}</h3>
              <span className="need-ai">需 AI</span>
              {analysis && <span className="tag">提示词 v{item.analysis_version ?? "-"} 存档</span>}
              <div className="grow" />
              <button className="btn !text-[0.8125rem]" onClick={() => runAnalysis(!!analysis)} disabled={analyzing}>
                {analyzing ? "分析中（约1-3分钟）…" : analysis ? "重新分析" : "开始 AI 分析"}
              </button>
            </div>
            {analysisErr && <div className="alert" role="alert">{analysisErr}</div>}
            {analysis ? (
              <div className="flex flex-col gap-[10px]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-[8px]">
                  {ANALYSIS_SECTIONS.map(([key, label, scoreKey]) => {
                    const text = analysis[key];
                    const score = analysis[scoreKey];
                    return typeof text === "string" && text ? (
                      <div key={key} className="rounded-[6px] border border-[var(--border)] px-[12px] py-[10px]">
                        <div className="flex justify-between items-baseline mb-[4px]">
                          <span className="text-[0.75rem] font-semibold">{label}</span>
                          {typeof score === "number" && <span className="badge data-mono">{score}</span>}
                        </div>
                        <p className="m-0 text-[0.8125rem] leading-[1.8]">{text}</p>
                      </div>
                    ) : null;
                  })}
                </div>
                {Array.isArray(analysis.keyFindings) && (analysis.keyFindings as string[]).length > 0 && (
                  <div>
                    <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">盘面与生平印证发现</div>
                    <ul className="m-0 pl-[18px] text-[0.8125rem] leading-[1.8]">
                      {(analysis.keyFindings as string[]).map((f) => <li key={f}>{f}</li>)}
                    </ul>
                  </div>
                )}
                {typeof analysis.disclaimer === "string" && (
                  <p className="m-0 text-[0.75rem] text-[var(--ink-light)]">{analysis.disclaimer}</p>
                )}
              </div>
            ) : (
              !analyzing && (
                <p className="m-0 text-[0.8125rem] text-[var(--ink-light)]">
                  AI 回看式分析该名人盘面：六维解读+盘面与生平印证发现。结果版本化缓存；需在「设置」页配置 AI。
                </p>
              )
            )}
          </section>

          {/* 与我的盘对比 */}
          <section className="panel p-[18px_20px]">
            <div className="flex flex-wrap items-center justify-between gap-[8px] mb-[10px]">
              <h3 className="!text-[0.9375rem] font-display m-0">{t("cases.compare")}</h3>
              {myCharts.length > 0 && (
                <select
                  className="field !w-auto !py-[4px] text-[0.8125rem]"
                  value={pickedChart ?? ""}
                  onChange={(e) => setPickedChart(Number(e.target.value))}
                  aria-label="选择我的命盘"
                >
                  {myCharts.map((c) => (
                    <option key={c.chart_id} value={c.chart_id}>{c.person} 的盘</option>
                  ))}
                </select>
              )}
            </div>
            {!myCharts.length && (
              <p className="m-0 text-[0.8125rem] text-[var(--ink-light)]">你还没有八字盘——去「排盘」建一张后可比对。</p>
            )}
            {myCharts.length > 0 && !simResult && <div className="text-[0.8125rem] text-[var(--ink-light)]">比对中…</div>}
            {simResult && (
              mySim ? (
                <div className="flex flex-col gap-[8px]">
                  <div className="flex items-center gap-[12px]">
                    <span className="data-mono text-[1.5rem] font-bold" style={{ color: "var(--brand)" }}>
                      {mySim.match_points}
                      <span className="text-[0.875rem] text-[var(--ink-light)]">/100</span>
                    </span>
                    <span className="text-[0.8125rem] text-[var(--ink-light)]">{mySim.interpretation}</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-[8px]">
                    {mySim.details.map((d) => (
                      <div key={d.pillar} className="rounded-[6px] border border-[var(--border)] px-[10px] py-[8px] text-center">
                        <div className="text-[0.6875rem] text-[var(--ink-light)]">{d.pillar}（{d.mine} vs {d.theirs}）</div>
                        <div className="data-mono text-[1rem] font-semibold">{d.points}<span className="text-[var(--ink-light)] text-[0.75rem]">/{d.max}</span></div>
                        <div className="text-[0.6875rem] text-[var(--ink-light)]">{d.note}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="m-0 text-[0.8125rem] text-[var(--ink-light)]">
                  此案例未进入你的相似榜前十（相似度较低）。完整榜单见「K线」页侧栏或案例库。
                </p>
              )
            )}
          </section>
        </div>

        {/* 侧栏：K线摘要 */}
        <aside className="flex flex-col gap-[16px] md:sticky md:top-[80px]">
          {ks && (
            <section className="panel p-[16px]">
              <h3 className="!text-[0.875rem] font-display m-0 mb-[10px]">K线摘要</h3>
              <div className="rounded-[6px] px-[10px] py-[8px] mb-[10px]" style={{ background: "var(--brand-light)" }}>
                <span className="data-mono text-[1.25rem] font-bold text-[var(--brand)]">{ks.avg_score}</span>
                <span className="text-[0.8125rem] text-[var(--ink-light)]"> 总均分 · {ks.theme} · 口径 {ks.policy_version}</span>
              </div>
              <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">最佳流年</div>
              {ks.best_years.map((b) => (
                <div key={b.year} className="flex justify-between text-[0.8125rem] py-[2px]">
                  <span><span className="data-mono">{b.year}</span> {b.ganZhi}</span>
                  <span className="data-mono font-semibold" style={{ color: "var(--brand)" }}>{b.score}</span>
                </div>
              ))}
              <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px] mt-[8px]">低谷流年</div>
              {ks.worst_years.map((b) => (
                <div key={b.year} className="flex justify-between text-[0.8125rem] py-[2px]">
                  <span><span className="data-mono">{b.year}</span> {b.ganZhi}</span>
                  <span className="data-mono font-semibold" style={{ color: "var(--fire)" }}>{b.score}</span>
                </div>
              ))}
            </section>
          )}
          <section className="panel p-[16px]">
            <h3 className="!text-[0.875rem] font-display m-0 mb-[8px]">说明</h3>
            <p className="m-0 text-[0.75rem] text-[var(--ink-light)] leading-[1.8]">
              案例出生时间已换算北京时间并做真太阳时校正后由观澜引擎排盘；评分与人生K线同口径。
              案例内容为传统命理文化研究素材，不构成对任何人物或机构的评价。
            </p>
          </section>
        </aside>
      </div>
    </main>
  );
}
