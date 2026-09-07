"use client";

/** 人生K线工作台（全功能版）：
 * 年度/月度(36月·近7月)/日级(61天) 三粒度K线 + AI深批（统一/并行双模式）+
 * 无API模式（复制提示词→外部AI→导入） + 年度深读 + Web3运势 + 数据表格/导出。 */

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  api,
  CelebrityCaseItem,
  CryptoFortuneLocal,
  DailyKlineResponse,
  KLineAiResult,
  KLinePoint,
  KLineResponse,
  KlinePromptResponse,
  Person,
  SimilarCasesResponse,
  YearlyReport,
} from "@/lib/api";
import { postSse } from "@/lib/sse";
import { useLocale } from "@/lib/i18n";
import { useWakeLock } from "@/lib/wakelock";
import { downloadSharePoster } from "@/lib/poster";
import KLineChart from "@/components/KLineChart";

const ASPECT_LABELS: Record<string, string> = {
  career: "事业",
  wealth: "财富",
  relationship: "感情",
  health: "身心",
};

const AGENT_LABELS: Record<string, string> = {
  kline_past: "前半生K线",
  kline_future: "后半生K线",
  crypto: "Web3深读",
  summary: "总评",
};

type WindowMode = "all" | "recent" | "dayun";

function KlineInner() {
  const params = useSearchParams();
  const paramChartId = params.get("chart_id");

  const [persons, setPersons] = useState<Person[]>([]);
  const [chartId, setChartId] = useState<number | null>(paramChartId ? Number(paramChartId) : null);
  const [data, setData] = useState<KLineResponse | null>(null);
  const [similar, setSimilar] = useState<SimilarCasesResponse | null>(null);
  const [err, setErr] = useState("");

  const [aiResult, setAiResult] = useState<KLineAiResult | null>(null);
  const [aiRunning, setAiRunning] = useState(false);
  const [aiMode, setAiMode] = useState<"unified" | "parallel">("unified");
  const [aiStage, setAiStage] = useState("");
  const [aiErr, setAiErr] = useState("");
  const [agentStates, setAgentStates] = useState<Record<string, "pending" | "done" | "error">>({});
  const [useAi, setUseAi] = useState(false);

  const [win, setWin] = useState<WindowMode>("all");
  const [dayunIdx, setDayunIdx] = useState(0);
  const [picked, setPicked] = useState<KLinePoint | null>(null);

  // 补全功能态
  const [dailyKline, setDailyKline] = useState<DailyKlineResponse | null>(null);
  const [reportYear, setReportYear] = useState<number>(new Date().getFullYear());
  const [report, setReport] = useState<YearlyReport | null>(null);
  const [monthlyWin, setMonthlyWin] = useState<"36" | "7">("36");
  const [showTable, setShowTable] = useState(false);
  const [showNoApi, setShowNoApi] = useState(false);
  const [promptText, setPromptText] = useState("");
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState("");
  const [copyOk, setCopyOk] = useState(false);

  // AI 深批期间防浏览器休眠
  useWakeLock(aiRunning);
  const { t } = useLocale();

  useEffect(() => {
    if (chartId != null) return;
    api
      .get<Person[]>("/api/person")
      .then(async (list) => {
        setPersons(list);
        if (!list.length) return;
        const charts = await api.get<{ id: number; system: number }[] | { id: number; system: string }[]>(
          `/api/chart/person/${list[0].id}/all`
        );
        const bazi = charts.find((c) => c.system === "bazi");
        if (bazi) setChartId(bazi.id);
      })
      .catch((e) => setErr(String(e.message ?? e)));
  }, [chartId]);

  const loadAll = useCallback((cid: number) => {
    setErr("");
    setData(null);
    setAiResult(null);
    setUseAi(false);
    setPicked(null);
    setDailyKline(null);
    setReport(null);
    api
      .get<KLineResponse>(`/api/kline/${cid}`)
      .then((d) => {
        setData(d);
        if (d.ai_reading) setAiResult(d.ai_reading.content);
        const nowYear = new Date().getFullYear();
        const di = d.yearly.dayun_periods.findIndex((p) => p.起 <= nowYear && nowYear <= p.止);
        setDayunIdx(di >= 0 ? di : 0);
      })
      .catch((e) => setErr(String(e.message ?? e)));
    api.get<DailyKlineResponse>(`/api/kline/${cid}/daily`).then(setDailyKline).catch(() => {});
    api
      .get<SimilarCasesResponse>(`/api/cases/similar/${cid}`)
      .then(setSimilar)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (chartId != null) loadAll(chartId);
  }, [chartId, loadAll]);

  // 年度深读：按需加载
  useEffect(() => {
    if (chartId == null) return;
    setReport(null);
    api
      .get<YearlyReport>(`/api/kline/${chartId}/report?year=${reportYear}`)
      .then(setReport)
      .catch(() => {});
  }, [chartId, reportYear]);

  function resetAgents(mode: string) {
    if (mode === "parallel") {
      setAgentStates({ kline_past: "pending", kline_future: "pending", crypto: "pending", summary: "pending" });
    } else {
      setAgentStates({});
    }
  }

  function handleSseEvent(e: { event: string; data: unknown }, parallel: boolean) {
    if (e.event === "progress") {
      const d = e.data as { stage?: string; message?: string };
      setAiStage(d.message ?? d.stage ?? "");
      if (parallel && d.stage?.startsWith("agent_")) {
        // agent_<name>_done | agent_<name>_error
        const rest = d.stage.slice(6);
        if (rest.endsWith("_done")) setAgentStates((s) => ({ ...s, [rest.slice(0, -4)]: "done" }));
        if (rest.endsWith("_error")) setAgentStates((s) => ({ ...s, [rest.slice(0, -6)]: "error" }));
      }
    } else if (e.event === "complete") {
      const result = e.data as KLineAiResult;
      setAiResult(result);
      setUseAi(result.mode === "ai");
      setAiRunning(false);
      setAiStage("");
    } else if (e.event === "error") {
      const d = e.data as { message?: string };
      setAiErr(d.message ?? "AI 深批失败");
      setAiRunning(false);
      setAiStage("");
    }
  }

  function runAi(force = false) {
    if (chartId == null || aiRunning) return;
    setAiRunning(true);
    setAiErr("");
    setAiStage("启动…");
    resetAgents(aiMode);
    const path = aiMode === "parallel" ? "/api/kline/ai-parallel" : "/api/kline/ai";
    postSse(path, { chart_id: chartId, force }, {
      onEvent: (e) => handleSseEvent(e, aiMode === "parallel"),
      onError: (e) => {
        setAiErr(e.message);
        setAiRunning(false);
        setAiStage("");
      },
    });
  }

  // 无API模式
  async function loadPrompt() {
    if (chartId == null) return;
    setCopyOk(false);
    const r = await api.get<KlinePromptResponse>(`/api/kline/${chartId}/prompt`);
    setPromptText(r.text);
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(promptText);
      setCopyOk(true);
    } catch {
      /* 剪贴板不可用时手动复制 */
    }
  }

  async function doImport() {
    if (chartId == null || !importText.trim()) return;
    setImportMsg("导入校验中…");
    try {
      const r = await api.post<KLineAiResult>("/api/kline/import", {
        chart_id: chartId,
        text: importText,
      });
      setAiResult(r);
      setUseAi(true);
      setImportMsg(`导入成功：AI 覆盖 ${r.points.filter((p) => p.source === "ai").length} 年`);
      setImportText("");
    } catch (e) {
      setImportMsg(e instanceof Error ? e.message : "导入失败");
    }
  }

  const yearly = data?.yearly;
  const points = useMemo<KLinePoint[]>(() => {
    if (!yearly) return [];
    const src = useAi && aiResult?.points?.length ? aiResult.points : yearly.points;
    const nowYear = new Date().getFullYear();
    if (win === "recent") {
      const i0 = Math.max(0, src.findIndex((p) => p.year === nowYear) - 14);
      return src.slice(i0, i0 + 30);
    }
    if (win === "dayun" && yearly.dayun_periods.length) {
      const dp = yearly.dayun_periods[dayunIdx];
      if (dp) return src.filter((p) => dp.起 <= p.year && p.year <= dp.止);
    }
    return src;
  }, [yearly, useAi, aiResult, win, dayunIdx]);

  const briefs =
    useAi && aiResult?.best_years?.length
      ? { best: aiResult.best_years, worst: aiResult.worst_years ?? [] }
      : { best: yearly?.best_years ?? [], worst: yearly?.worst_years ?? [] };

  const monthlyPoints = useMemo(() => {
    if (!data) return [];
    return monthlyWin === "7" ? data.monthly.points.slice(13, 20) : data.monthly.points;
  }, [data, monthlyWin]);

  function exportHtml() {
    const svg = document.querySelector("svg[role='img']");
    if (!svg) return;
    const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>人生K线导出</title>
<style>body{font-family:'Noto Serif SC',serif;background:#faf9f5;padding:24px}
h1{font-size:18px;color:#1e3a34}p{color:#6b6b66;font-size:12px}</style></head>
<body><h1>${data?.person?.name ?? ""} · 人生K线（${yearly?.policy_version ?? ""}）</h1>
${svg.outerHTML}
<p>评分=流年干支与原局、大运作用的确定性量化，研究参考口径，非吉凶断言。观澜命理工作台导出。</p>
</body></html>`;
    const blob = new Blob([html], { type: "text/html" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `人生K线_${data?.person?.name ?? "命盘"}.html`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  if (!err && !data && chartId == null && persons.length === 0) {
    return (
      <main className="max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] pt-[32px] pb-[80px]">
        <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--ink)] m-0 mb-[16px]">人生K线</h1>
        <div className="alert">还没有人物档案——先回首页排一张八字盘，这里会生成人生运势K线。</div>
      </main>
    );
  }

  return (
    <main className="max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] pt-[32px] pb-[80px]">
      {/* 头行 */}
      <div className="flex flex-wrap items-end justify-between gap-[10px] mb-[18px]">
        <div>
          <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--ink)] m-0">{t("kline.title")}</h1>
          {data && (
            <p className="m-0 mt-[4px] text-[0.8125rem] text-[var(--ink-light)]">
              {data.person?.name ?? "—"}
              {data.person?.gender === "male" ? " · 乾造" : data.person?.gender === "female" ? " · 坤造" : ""} ·{" "}
              {Object.values(data.four_pillars ?? {}).join(" ")} · {data.engine_name} {data.engine_version}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-[8px] print:hidden">
          {showTable ? (
            <button className="badge cursor-pointer" onClick={() => setShowTable(false)}>{t("kline.table")}</button>
          ) : (
            <button className="badge cursor-pointer" onClick={() => setShowTable(true)}>{t("kline.table")}</button>
          )}
          <button className="badge cursor-pointer" onClick={exportHtml}>{t("kline.export")}</button>
          <button className="badge cursor-pointer" onClick={() => data && downloadSharePoster(data, useAi && aiResult?.points?.length ? aiResult.points : data.yearly.points)}>{t("kline.poster")}</button>
          <button className="badge cursor-pointer" onClick={() => window.print()}>{t("kline.print")}</button>
          {chartId != null && (
            <Link href={`/chart/${chartId}`} className="btn-ghost no-underline !text-[0.8125rem]">
              完整命盘 →
            </Link>
          )}
        </div>
      </div>

      {err && (
        <div className="alert" role="alert">{err}（先去「排盘」建一张八字盘）</div>
      )}

      {/* 加载骨架：后端确定性推算约 1–2 秒，占位避免整页空白 */}
      {!data && !err && (
        <div className="flex flex-col gap-[20px]" role="status" aria-label="K线推算中">
          <div className="panel p-[18px_20px] flex flex-col gap-[12px]">
            <div className="skeleton h-[14px] w-[120px]" />
            <div className="skeleton h-[240px] w-full" style={{ borderRadius: 8 }} />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-[8px]">
              {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-[56px]" />)}
            </div>
          </div>
          <div className="panel p-[18px_20px] flex flex-col gap-[10px]">
            <div className="skeleton h-[14px] w-[160px]" />
            <div className="skeleton h-[72px] w-full" />
          </div>
          <p className="m-0 text-[0.8125rem] text-[var(--ink-light)]">
            正在按流年干支与大运推算 100 年评分（确定性计算，无随机数）…
          </p>
        </div>
      )}

      {data && yearly && (
        <div className="grid grid-cols-1 md:grid-cols-[1fr_300px] gap-[20px] items-start">
          {/* ── 主栏 ── */}
          <div className="flex flex-col gap-[20px] min-w-0">
            {/* 年度K线 */}
            <section className="panel p-[18px_20px]">
              <div className="flex flex-wrap items-center justify-between gap-[8px] mb-[10px]">
                <h3 className="!text-[0.9375rem] font-display m-0">{t("kline.yearly")}</h3>
                <div className="flex items-center gap-[4px] flex-wrap">
                  {([["all", "全程"], ["recent", "近30年"], ["dayun", "按大运"]] as const).map(([m, label]) => (
                    <button
                      key={m}
                      className="badge cursor-pointer"
                      aria-pressed={win === m}
                      onClick={() => setWin(m)}
                      style={win === m ? { background: "var(--brand)", color: "var(--on-brand)", borderColor: "transparent" } : undefined}
                    >
                      {label}
                    </button>
                  ))}
                  {win === "dayun" && yearly.dayun_periods.length > 0 && (
                    <>
                      <button className="badge cursor-pointer" aria-label="上一段大运" disabled={dayunIdx === 0}
                        onClick={() => setDayunIdx((i) => Math.max(0, i - 1))}
                        style={dayunIdx === 0 ? { opacity: 0.4, cursor: "default" } : undefined}>◀</button>
                      <span className="text-[0.8125rem] font-display px-[2px]">
                        {yearly.dayun_periods[dayunIdx]?.name}
                        <span className="data-mono text-[var(--ink-light)]">
                          （{yearly.dayun_periods[dayunIdx]?.起}–{yearly.dayun_periods[dayunIdx]?.止}，均分{yearly.dayun_periods[dayunIdx]?.avg_score}）
                        </span>
                      </span>
                      <button className="badge cursor-pointer" aria-label="下一段大运" disabled={dayunIdx >= yearly.dayun_periods.length - 1}
                        onClick={() => setDayunIdx((i) => Math.min(yearly.dayun_periods.length - 1, i + 1))}
                        style={dayunIdx >= yearly.dayun_periods.length - 1 ? { opacity: 0.4, cursor: "default" } : undefined}>▶</button>
                    </>
                  )}
                </div>
              </div>

              <KLineChart points={points} kind="yearly" currentYear={new Date().getFullYear()} onPointClick={setPicked} />

              {/* 摘要条 */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-[8px] mt-[14px]">
                {([
                  ["总均分", yearly.summary.avg_score, yearly.summary.theme],
                  ["吉年数", yearly.summary.lucky_years_count, "评分 ≥ 60"],
                  ["凶年数", yearly.summary.tough_years_count, "评分 < 40"],
                  [
                    useAi && aiResult?.avg_score != null ? "AI均分" : "最佳三年",
                    useAi && aiResult?.avg_score != null ? aiResult.avg_score : (briefs.best[0]?.ganZhi ?? "—"),
                    useAi && aiResult?.avg_score != null ? "AI 深批口径" : (briefs.best[0] ? `${briefs.best[0].year} ${briefs.best[0].score}分` : ""),
                  ],
                ] as const).map(([k, v, sub]) => (
                  <div key={k} className="rounded-[6px] px-[10px] py-[8px]" style={{ background: "var(--brand-light)" }}>
                    <div className="text-[0.6875rem] text-[var(--ink-light)]">{k}</div>
                    <div className="data-mono text-[1.0625rem] font-semibold text-[var(--brand)]">{v}</div>
                    <div className="text-[0.6875rem] text-[var(--ink-light)]">{sub}</div>
                  </div>
                ))}
              </div>

              {/* 峰谷三年 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-[8px] mt-[10px]">
                <div className="rounded-[6px] border border-[var(--border)] px-[12px] py-[8px]">
                  <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">最佳流年 TOP3</div>
                  {briefs.best.map((b) => (
                    <div key={b.year} className="flex justify-between text-[0.8125rem] py-[2px]">
                      <span><span className="data-mono">{b.year}</span> {b.ganZhi}<span className="text-[var(--ink-light)] text-[0.75rem]"> {b.reason}</span></span>
                      <span className="data-mono font-semibold" style={{ color: "var(--brand)" }}>{b.score}</span>
                    </div>
                  ))}
                </div>
                <div className="rounded-[6px] border border-[var(--border)] px-[12px] py-[8px]">
                  <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">低谷流年 TOP3</div>
                  {briefs.worst.map((b) => (
                    <div key={b.year} className="flex justify-between text-[0.8125rem] py-[2px]">
                      <span><span className="data-mono">{b.year}</span> {b.ganZhi}<span className="text-[var(--ink-light)] text-[0.75rem]"> {b.reason}</span></span>
                      <span className="data-mono font-semibold" style={{ color: "var(--fire)" }}>{b.score}</span>
                    </div>
                  ))}
                </div>
              </div>

              {picked && (
                <div className="mt-[10px] p-[12px_14px] rounded-[6px]" style={{ background: "var(--brand-light)" }} role="status">
                  <div className="flex items-baseline gap-[10px] flex-wrap">
                    <b className="font-display text-[1rem]">{picked.year}年 · {picked.ganZhi}</b>
                    <span className="text-[0.8125rem] text-[var(--ink-light)]">虚岁 {picked.age} · {picked.daYun}运</span>
                    <span className="data-mono text-[0.8125rem]">开{picked.open} 收{picked.close} 高{picked.high} 低{picked.low}</span>
                    <span className="data-mono font-semibold">评分 {picked.score}</span>
                    {picked.source === "ai" && <span className="badge">AI</span>}
                  </div>
                  <p className="m-0 mt-[4px] text-[0.8125rem]">{picked.reason}</p>
                </div>
              )}

              {/* 数据表格 */}
              {showTable && (
                <div className="mt-[12px] max-h-[320px] overflow-auto rounded-[6px] border border-[var(--border)]">
                  <table className="w-full text-[0.75rem]" style={{ borderCollapse: "collapse" }}>
                    <thead className="sticky top-0">
                      <tr style={{ background: "var(--brand-light)" }}>
                        {["年份", "干支", "虚岁", "大运", "开", "收", "高", "低", "评分", "依据", "源"].map((h) => (
                          <th key={h} className="px-[8px] py-[6px] text-left font-normal whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(useAi && aiResult?.points?.length ? aiResult.points : yearly.points).map((p) => (
                        <tr key={p.year} style={{ borderBottom: "1px solid var(--border-soft)" }}>
                          <td className="px-[8px] py-[4px] data-mono">{p.year}</td>
                          <td className="px-[8px] py-[4px] font-display">{p.ganZhi}</td>
                          <td className="px-[8px] py-[4px] data-mono">{p.age}</td>
                          <td className="px-[8px] py-[4px]">{p.daYun}</td>
                          <td className="px-[8px] py-[4px] data-mono">{p.open}</td>
                          <td className="px-[8px] py-[4px] data-mono">{p.close}</td>
                          <td className="px-[8px] py-[4px] data-mono">{p.high}</td>
                          <td className="px-[8px] py-[4px] data-mono">{p.low}</td>
                          <td className="px-[8px] py-[4px] data-mono font-semibold">{p.score}</td>
                          <td className="px-[8px] py-[4px] text-[var(--ink-light)]">{p.reason}</td>
                          <td className="px-[8px] py-[4px]">{p.source === "ai" ? "AI" : "本地"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* AI 深批区（统一/并行双模式） */}
            <section className="panel p-[18px_20px]">
              <div className="flex flex-wrap items-center gap-[8px] mb-[10px]">
                <h3 className="!text-[0.9375rem] font-display m-0">{t("kline.ai")}</h3>
                <span className="need-ai">需 AI</span>
                {aiResult?.mode === "ai" && (
                  <span className="badge" style={{ background: "var(--brand-light)", color: "var(--brand)", borderColor: "transparent" }}>
                    已有结果{aiResult.from_cache ? "（存档）" : ""}{aiResult.imported ? "（外部导入）" : ""}
                  </span>
                )}
                <div className="grow" />
                <div className="flex gap-[2px] p-[2px] rounded-[6px]" style={{ background: "var(--brand-light)" }} role="group" aria-label="深批模式">
                  {([["unified", "统一"], ["parallel", "并行"]] as const).map(([m, label]) => (
                    <button key={m} className="badge cursor-pointer" aria-pressed={aiMode === m} onClick={() => setAiMode(m)}
                      style={aiMode === m ? { background: "var(--brand)", color: "var(--on-brand)", borderColor: "transparent" } : undefined}>
                      {label}
                    </button>
                  ))}
                </div>
                {aiResult?.mode === "ai" && (
                  <button className="badge cursor-pointer" aria-pressed={useAi} onClick={() => setUseAi((v) => !v)}
                    style={useAi ? { background: "var(--brand)", color: "var(--on-brand)", borderColor: "transparent" } : undefined}>
                    {useAi ? "展示 AI 结果中" : "切到 AI 结果"}
                  </button>
                )}
                <button className="btn !text-[0.8125rem]" onClick={() => runAi(!!aiResult)} disabled={aiRunning}>
                  {aiRunning ? "深批中…" : aiResult?.mode === "ai" ? "重新深批" : "开始深批"}
                </button>
                <button className="badge cursor-pointer" aria-pressed={showNoApi} onClick={() => { setShowNoApi((v) => !v); if (!showNoApi && !promptText) loadPrompt(); }}>
                  无AI？复制提示词
                </button>
              </div>

              <p className="m-0 mb-[8px] text-[0.75rem] text-[var(--ink-light)]">
                {aiMode === "unified"
                  ? "统一模式：单次调用生成全量100年（稳，约1–3分钟）。"
                  : "并行模式：前半生/后半生K线 + Web3深读 + 总评四路同时分析，逐路完成即显示（更快，消耗略高）。"}
              </p>

              {/* 并行 Agent 状态芯片 */}
              {Object.keys(agentStates).length > 0 && (
                <div className="flex flex-wrap gap-[6px] mb-[8px]">
                  {Object.entries(agentStates).map(([name, st]) => (
                    <span key={name} className="badge" style={
                      st === "done" ? { background: "var(--brand)", color: "var(--on-brand)", borderColor: "transparent" }
                      : st === "error" ? { background: "var(--fire-bg)", color: "var(--fire)", borderColor: "transparent" }
                      : { background: "var(--brand-light)", color: "var(--ink-light)", borderColor: "transparent" }
                    }>
                      {AGENT_LABELS[name] ?? name} {st === "done" ? "✓" : st === "error" ? "✗" : "…"}
                    </span>
                  ))}
                </div>
              )}

              {aiRunning && (
                <div className="p-[12px] rounded-[6px] flex items-center gap-[10px]" style={{ background: "var(--brand-light)" }} role="status" aria-live="polite">
                  <span className="ms-icon text-[16px] text-[var(--brand)]" aria-hidden>hourglass_top</span>
                  <span className="text-[0.8125rem]">{aiStage || "AI 深批中…"}</span>
                </div>
              )}
              {aiErr && <div className="alert" role="alert">{aiErr}</div>}

              {aiResult && !aiRunning && (
                <div className="flex flex-col gap-[8px]">
                  {aiResult.warnings?.map((w) => (
                    <div key={w} className="text-[0.8125rem]" style={{ color: "var(--fire)" }}>⚠ {w}</div>
                  ))}
                  {aiResult.mode === "ai" && aiResult.summary && (
                    <div className="p-[12px_14px] rounded-[6px]" style={{ background: "var(--brand-light)" }}>
                      <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">
                        AI 走势总评（提示词 v{aiResult.prompt_version ?? "-"} · {aiResult.policy_version}）
                      </div>
                      <p className="m-0 text-[0.875rem] leading-[1.8]">{aiResult.summary}</p>
                    </div>
                  )}
                  {aiResult.mode === "ai" && (aiResult.key_years?.length ?? 0) > 0 && (
                    <div>
                      <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">关键年份</div>
                      <div className="flex flex-wrap gap-[6px]">
                        {aiResult.key_years?.map((k) => (
                          <span key={k.year} className="badge" title={k.reason}>
                            {k.year} · {k.type === "peak" ? "巅峰" : k.type === "trough" ? "低谷" : "转折"}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {aiResult.mode === "ai" && (aiResult.advice?.length ?? 0) > 0 && (
                    <ul className="m-0 pl-[18px] text-[0.8125rem] leading-[1.8]">
                      {aiResult.advice?.map((a) => <li key={a}>{a}</li>)}
                    </ul>
                  )}
                </div>
              )}

              {/* 无API模式 */}
              {showNoApi && (
                <div className="mt-[10px] flex flex-col gap-[8px] p-[12px] rounded-[6px]" style={{ background: "var(--brand-light)" }}>
                  <div className="text-[0.75rem] text-[var(--ink-light)]">
                    ① 复制下方完整提示词 → 发给任意 AI（ChatGPT/Claude/Gemini）→ ② 把返回 JSON 粘贴到下面导入。
                  </div>
                  <div className="flex items-center gap-[8px]">
                    <button className="btn !text-[0.75rem]" onClick={copyPrompt} disabled={!promptText}>
                      {copyOk ? "已复制 ✓" : "复制提示词"}
                    </button>
                    <span className="text-[0.75rem] text-[var(--ink-light)]">{promptText ? `已生成（v${promptText.length}字）` : "生成中…"}</span>
                  </div>
                  <textarea className="field w-full text-[0.75rem]" rows={4} readOnly value={promptText} aria-label="提示词全文（可手动复制）" />
                  <textarea
                    className="field w-full text-[0.75rem]"
                    rows={4}
                    placeholder="把 AI 返回的完整 JSON 粘贴到这里…"
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    aria-label="粘贴AI返回JSON"
                  />
                  <div className="flex items-center gap-[8px]">
                    <button className="btn !text-[0.8125rem]" onClick={doImport} disabled={!importText.trim()}>导入结果</button>
                    {importMsg && <span className="text-[0.75rem]">{importMsg}</span>}
                  </div>
                </div>
              )}
            </section>

            {/* 年度深读 */}
            <section className="panel p-[18px_20px]">
              <div className="flex flex-wrap items-center justify-between gap-[8px] mb-[10px]">
                <h3 className="!text-[0.9375rem] font-display m-0">{t("kline.report")}</h3>
                <select
                  className="field !w-auto !py-[4px] text-[0.8125rem]"
                  value={reportYear}
                  onChange={(e) => setReportYear(Number(e.target.value))}
                  aria-label="选择年份"
                >
                  {Array.from({ length: 41 }, (_, i) => new Date().getFullYear() - 20 + i).map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
              {report ? (
                <div className="flex flex-col gap-[10px]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-[8px]">
                    <div className="rounded-[6px] border border-[var(--border)] px-[12px] py-[8px]">
                      <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">{report.year}年 · 较旺月份</div>
                      <div className="flex flex-wrap gap-[4px]">
                        {report.favorable_months.map((m) => (
                          <span key={m} className="badge" style={{ background: "var(--brand-light)", color: "var(--brand)", borderColor: "transparent" }}>{m}月</span>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-[6px] border border-[var(--border)] px-[12px] py-[8px]">
                      <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">较弱月份</div>
                      <div className="flex flex-wrap gap-[4px]">
                        {report.challenging_months.length ? report.challenging_months.map((m) => (
                          <span key={m} className="badge">{m}月</span>
                        )) : <span className="text-[0.8125rem] text-[var(--ink-light)]">无明显弱月</span>}
                      </div>
                    </div>
                  </div>
                  <div>
                    <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">未来机会窗口（K线评分衍生）</div>
                    {report.opportunities.length ? report.opportunities.map((o) => (
                      <div key={o.year} className="flex justify-between items-baseline text-[0.8125rem] py-[3px] border-b border-[var(--border-soft)]">
                        <span><span className="data-mono font-semibold">{o.year}</span> {o.sector}</span>
                        <span className="text-[var(--ink-light)] text-[0.75rem]">{o.basis}</span>
                      </div>
                    )) : <div className="text-[0.8125rem] text-[var(--ink-light)]">近20年无评分≥70的年份</div>}
                  </div>
                  {report.crisis_times.length > 0 && (
                    <div>
                      <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">低位区间（连续低谷年）</div>
                      {report.crisis_times.map((c) => (
                        <div key={c.start_year} className="p-[10px_12px] rounded-[6px] mb-[6px]" style={{ background: "var(--fire-bg)" }}>
                          <div className="text-[0.8125rem]">
                            <span className="data-mono">{c.start_year}–{c.end_year}</span> · 强度{c.severity} · {c.description}
                          </div>
                          <div className="text-[0.75rem] text-[var(--ink-light)] mt-[2px]">缓解：{c.mitigation}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="text-[0.8125rem]">
                    <span className="text-[var(--ink-light)]">生肖气场：</span>
                    {report.zodiac_compatibility.year_zodiac}年 · 相合 {report.zodiac_compatibility.favorable.join("、") || "—"}
                    {report.zodiac_compatibility.challenging.length > 0 && (
                      <> · 相冲 {report.zodiac_compatibility.challenging.join("、")}</>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-[0.8125rem] text-[var(--ink-light)]">读取中…</div>
              )}
            </section>

            {/* 月度K线（36月/近7月） */}
            <section className="panel p-[18px_20px]">
              <div className="flex flex-wrap items-center justify-between gap-[8px] mb-[10px]">
                <h3 className="!text-[0.9375rem] font-display m-0">流月 K线</h3>
                <div className="flex items-center gap-[4px]">
                  {([["36", "36月全览"], ["7", "近7月特写"]] as const).map(([m, label]) => (
                    <button key={m} className="badge cursor-pointer" aria-pressed={monthlyWin === m} onClick={() => setMonthlyWin(m)}
                      style={monthlyWin === m ? { background: "var(--brand)", color: "var(--on-brand)", borderColor: "transparent" } : undefined}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <KLineChart points={monthlyPoints} kind="monthly" height={monthlyWin === "7" ? 220 : 240} />
              {/* 当月主题与关键日期 */}
              {data.monthly.current_month && (
                <div className="mt-[10px] p-[12px_14px] rounded-[6px] flex flex-wrap items-baseline gap-x-[16px] gap-y-[6px]" style={{ background: "var(--brand-light)" }}>
                  <span className="text-[0.875rem]">
                    <span className="text-[var(--ink-light)] text-[0.75rem]">当月主题：</span>
                    <b className="font-display">{data.monthly.current_month.theme}</b>
                  </span>
                  {data.monthly.current_month.key_dates.map((k) => (
                    <span key={k.day} className="text-[0.8125rem]">
                      <span className="data-mono">{k.day}日</span>
                      <span className="data-mono text-[var(--ink-light)]">({k.score})</span>{" "}
                      <span style={{ color: k.score >= 60 ? "var(--brand)" : "var(--fire)" }}>{k.event}</span>
                    </span>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-[8px] mt-[10px]">
                <div className="rounded-[6px] border border-[var(--border)] px-[12px] py-[8px]">
                  <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">较佳流月</div>
                  {data.monthly.best_months.map((b) => (
                    <div key={b.label} className="flex justify-between text-[0.8125rem] py-[2px]">
                      <span><span className="data-mono">{b.label}</span> {b.ganZhi}</span>
                      <span className="data-mono font-semibold" style={{ color: "var(--brand)" }}>{b.score}</span>
                    </div>
                  ))}
                </div>
                <div className="rounded-[6px] border border-[var(--border)] px-[12px] py-[8px]">
                  <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">较弱流月</div>
                  {data.monthly.worst_months.map((b) => (
                    <div key={b.label} className="flex justify-between text-[0.8125rem] py-[2px]">
                      <span><span className="data-mono">{b.label}</span> {b.ganZhi}</span>
                      <span className="data-mono font-semibold" style={{ color: "var(--fire)" }}>{b.score}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* 日级K线（61天） */}
            <section className="panel p-[18px_20px]">
              <div className="flex flex-wrap items-center justify-between gap-[8px] mb-[10px]">
                <h3 className="!text-[0.9375rem] font-display m-0">流日 K线 · 61天（前30 + 今日 + 后30）</h3>
                {dailyKline && <span className="text-[0.75rem] text-[var(--ink-light)]">区间均分 {dailyKline.avg_score} · {dailyKline.note}</span>}
              </div>
              {dailyKline ? (
                <>
                  <KLineChart points={dailyKline.points} kind="daily" height={220} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-[8px] mt-[10px]">
                    <div className="rounded-[6px] border border-[var(--border)] px-[12px] py-[8px]">
                      <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">较佳流日</div>
                      {dailyKline.best_days.map((b) => (
                        <div key={b.date} className="flex justify-between text-[0.8125rem] py-[2px]">
                          <span><span className="data-mono">{b.label}</span> {b.ganZhi}<span className="text-[var(--ink-light)] text-[0.75rem]"> {b.reason}</span></span>
                          <span className="data-mono font-semibold" style={{ color: "var(--brand)" }}>{b.score}</span>
                        </div>
                      ))}
                    </div>
                    <div className="rounded-[6px] border border-[var(--border)] px-[12px] py-[8px]">
                      <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">较弱流日</div>
                      {dailyKline.worst_days.map((b) => (
                        <div key={b.date} className="flex justify-between text-[0.8125rem] py-[2px]">
                          <span><span className="data-mono">{b.label}</span> {b.ganZhi}</span>
                          <span className="data-mono font-semibold" style={{ color: "var(--fire)" }}>{b.score}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="text-[0.8125rem] text-[var(--ink-light)]">读取中…</div>
              )}
            </section>

            {/* Web3 运势 */}
            <section className="panel p-[18px_20px]">
              <div className="flex items-center gap-[8px] mb-[10px]">
                <h3 className="!text-[0.9375rem] font-display m-0">{t("kline.web3")}</h3>
                <span className="need-ai">AI 增强</span>
                <span className="text-[0.6875rem] text-[var(--ink-light)]">{data.crypto_local.disclaimer}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-[8px] mb-[10px]">
                {([
                  ["偏财五行", `${data.crypto_local.wealth_element}（占比${data.crypto_local.wealth_ratio}）`],
                  ["偏财强度", data.crypto_local.wealth_strength],
                  ["交易风格", data.crypto_local.trade_style],
                  ["风格提示", data.crypto_local.style_tip],
                ] as const).map(([k, v]) => (
                  <div key={k} className="rounded-[6px] border border-[var(--border)] px-[10px] py-[8px]">
                    <div className="text-[0.6875rem] text-[var(--ink-light)]">{k}</div>
                    <div className="text-[0.8125rem] leading-[1.5]">{v}</div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-[8px]">
                <div className="rounded-[6px] border border-[var(--border)] px-[12px] py-[8px]">
                  <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">偏财旺年（未来20年候选）</div>
                  {data.crypto_local.rich_years.map((y) => (
                    <div key={y.year} className="flex justify-between text-[0.8125rem] py-[2px]">
                      <span><span className="data-mono">{y.year}</span><span className="text-[var(--ink-light)] text-[0.75rem]"> {y.basis}</span></span>
                      <span className="data-mono font-semibold" style={{ color: "var(--brand)" }}>{y.score}</span>
                    </div>
                  ))}
                </div>
                <div className="rounded-[6px] border border-[var(--border)] px-[12px] py-[8px]">
                  <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">风险流年（比劫/官杀冲克）</div>
                  {data.crypto_local.risk_years.length ? data.crypto_local.risk_years.map((y) => (
                    <div key={y.year} className="flex justify-between text-[0.8125rem] py-[2px]">
                      <span><span className="data-mono">{y.year}</span><span className="text-[var(--ink-light)] text-[0.75rem]"> {y.basis}</span></span>
                      <span className="data-mono font-semibold" style={{ color: "var(--fire)" }}>{y.score}</span>
                    </div>
                  )) : <div className="text-[0.8125rem] text-[var(--ink-light)]">未来20年无明显风险流年</div>}
                </div>
              </div>
              {aiResult?.crypto_deep && (
                <div className="mt-[10px] p-[12px_14px] rounded-[6px]" style={{ background: "var(--brand-light)" }}>
                  <div className="text-[0.6875rem] text-[var(--ink-light)] mb-[4px]">AI 深读（并行模式 crypto Agent）</div>
                  <p className="m-0 text-[0.875rem] leading-[1.8]">{String(aiResult.crypto_deep.summary ?? "")}</p>
                  {Array.isArray(aiResult.crypto_deep.rich_years) && (aiResult.crypto_deep.rich_years as { year: number; note: string }[]).map((y) => (
                    <p key={y.year} className="m-0 mt-[4px] text-[0.8125rem]"><span className="data-mono">{y.year}</span> {y.note}</p>
                  ))}
                  {Array.isArray(aiResult.crypto_deep.discipline) && (
                    <ul className="m-0 mt-[6px] pl-[18px] text-[0.8125rem] leading-[1.8]">
                      {(aiResult.crypto_deep.discipline as string[]).map((d) => <li key={d}>{d}</li>)}
                    </ul>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* ── 侧栏 ── */}
          <aside className="flex flex-col gap-[16px] md:sticky md:top-[80px]">
            {/* 今日评分 + 幸运衍生 */}
            <section className="panel p-[16px]">
              <h3 className="!text-[0.875rem] font-display m-0 mb-[10px]">{t("kline.score")}</h3>
              <div className="flex items-center gap-[14px]">
                <div className="w-[64px] h-[64px] rounded-full flex flex-col items-center justify-center shrink-0"
                  style={{ border: "3px solid var(--brand)", background: "var(--brand-light)" }}>
                  <span className="data-mono text-[1.25rem] font-bold text-[var(--brand)] leading-none">{data.daily_score.overall_score}</span>
                  <span className="text-[0.625rem] text-[var(--ink-light)]">总分</span>
                </div>
                <div className="text-[0.8125rem] leading-[1.7] min-w-0">
                  <div className="data-mono">{data.daily_score.day_ganzhi}日</div>
                  <div className="text-[var(--ink-light)] text-[0.75rem]">{data.daily_score.basis}</div>
                </div>
              </div>
              <div className="flex flex-col gap-[6px] mt-[12px]">
                {Object.entries(data.daily_score.aspects).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-[8px]">
                    <span className="text-[0.75rem] text-[var(--ink-light)] w-[32px] shrink-0">{ASPECT_LABELS[k] ?? k}</span>
                    <div className="wuxing-bar-track grow"><div className="wuxing-bar-fill" style={{ width: `${v}%`, background: "var(--brand)" }} /></div>
                    <span className="data-mono text-[0.75rem] w-[22px] text-right">{v}</span>
                  </div>
                ))}
              </div>
              {data.daily_score.lucky_numbers && (
                <div className="mt-[12px] pt-[10px] border-t border-[var(--border-soft)] text-[0.75rem] leading-[1.9]">
                  <div><span className="text-[var(--ink-light)]">幸运数字：</span><span className="data-mono">{data.daily_score.lucky_numbers.join(" · ")}</span></div>
                  <div><span className="text-[var(--ink-light)]">幸运色：</span>{data.daily_score.lucky_colors?.join(" / ")}</div>
                  <div><span className="text-[var(--ink-light)]">吉时：</span>{data.daily_score.auspicious_hours?.join("、")}</div>
                  <div className="text-[var(--ink-light)]">今日宜：{data.daily_score.advice?.[0]}</div>
                </div>
              )}
            </section>

            {/* 相似名人盘 */}
            <section className="panel p-[16px]">
              <div className="flex items-center justify-between mb-[10px]">
                <h3 className="!text-[0.875rem] font-display m-0">{t("kline.similar")}</h3>
                <Link href="/cases" className="no-underline text-[0.75rem]" style={{ color: "var(--brand)" }}>案例库 →</Link>
              </div>
              {similar?.matches.slice(0, 3).map((m: CelebrityCaseItem) => (
                <Link key={m.id} href={`/cases/${m.id}`}
                  className="flex items-center justify-between no-underline py-[7px] border-b border-[var(--border-soft)] last:border-b-0">
                  <span className="text-[0.8125rem] text-[var(--ink)] min-w-0 truncate">
                    {m.name}<span className="text-[var(--ink-light)] text-[0.6875rem]"> {m.day_master}·{m.day_master_element}</span>
                  </span>
                  <span className="badge data-mono shrink-0 ml-[6px]"
                    style={(m.similarity?.match_points ?? 0) >= 60 ? { background: "var(--brand)", color: "var(--on-brand)", borderColor: "transparent" } : undefined}>
                    {m.similarity?.match_points ?? 0}%
                  </span>
                </Link>
              ))}
              {!similar && <div className="text-[0.8125rem] text-[var(--ink-light)]">读取中…</div>}
            </section>

            {/* 口径说明 */}
            <section className="panel p-[16px] print:hidden">
              <h3 className="!text-[0.875rem] font-display m-0 mb-[8px]">口径说明</h3>
              <ul className="m-0 pl-[16px] text-[0.75rem] text-[var(--ink-light)] leading-[1.8]">
                <li>评分 = 干支与原局、大运作用的确定性量化（基准50 ± 十神/冲合修正），虚岁口径，立春界换年。</li>
                <li>K线口径 {yearly.policy_version} · 引擎 {data.engine_name} {data.engine_version}。</li>
                <li>
                  <Link href="/privacy" className="no-underline" style={{ color: "var(--brand)" }}>
                    隐私政策与使用边界 →
                  </Link>
                </li>
                <li>{yearly.note}</li>
              </ul>
            </section>
          </aside>
        </div>
      )}
    </main>
  );
}

export default function KlinePage() {
  return (
    <Suspense fallback={<main className="max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] pt-[32px] text-[0.875rem] text-[var(--ink-light)]">K线读取中…</main>}>
      <KlineInner />
    </Suspense>
  );
}
