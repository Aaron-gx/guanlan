"use client";

import { FormEvent, useState } from "react";
import { api, ApiError } from "@/lib/api";
import AiProgress from "@/components/AiProgress";
import RecordVerify from "@/components/RecordVerify";

interface Palace {
  palace: number; name: string; direction: string; trigram: string;
  earth_stem: string | null; sky_stem: string | null; stem_relation: string | null;
  star: string | null; door: string | null; god: string | null;
  is_center: boolean; hosts_center: boolean;
}
interface QimenChart {
  chart: {
    dun_type: string; yuan: string; ju_number: number; xunshou: string;
    kongwang: string; day_kongwang: string; yima: { branch?: string; palace?: number } | null;
    zhifu: { star?: string; palace?: number }; zhishi: { door?: string; palace?: number };
    detected_patterns: { name: string; type?: string; note?: string }[];
    palaces: Palace[];
  };
  calendar?: { lunar?: Record<string, unknown>; solar?: Record<string, unknown> };
  interpretation?: {
    summary?: { question_focus?: string; core?: string; tendency?: string };
    analysis?: { aspect: string; text: string }[];
    advice?: string[];
  } | null;
  note_interpretation?: string;
}

/** 九宫格排布（洛书方位）：巽4 离9 坤2 / 震3 中5 兑7 / 艮8 坎1 乾6 */
const GRID_ORDER = [4, 9, 2, 3, 5, 7, 8, 1, 6];

const QUESTION_TYPES = ["综合", "求财", "事业", "感情", "出行", "健康", "官司", "学业"];

export default function QimenPage() {
  const [qtype, setQtype] = useState("综合");
  const [goal, setGoal] = useState("");
  const [timeInput, setTimeInput] = useState("");
  const [chart, setChart] = useState<QimenChart | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [startedAt, setStartedAt] = useState(0);

  async function pai(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setStartedAt(Date.now());
    try {
      const body: Record<string, unknown> = {
        question_type: qtype,
        question_goal: goal,
        calendar_type: timeInput ? "solar" : "now",
      };
      if (timeInput) body.time_input = timeInput;
      setChart(await api.post<QimenChart>("/api/qimen/pai", body));
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : String(e2));
    } finally {
      setBusy(false);
    }
  }

  const c = chart?.chart;
  const byNo = new Map((c?.palaces ?? []).map((p) => [p.palace, p]));

  return (
    <div>
      <main className="w-full max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-xl)] md:py-[var(--space-3xl)] flex flex-col gap-[var(--space-lg)]">
        <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--color-primary)] m-0" data-reveal>奇门遁甲</h1>

        <form onSubmit={pai} className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-md)]" data-reveal>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-[var(--space-md)]">
            <label className="block">
              <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]">所问类型</span>
              <select className="field" value={qtype} onChange={(e) => setQtype(e.target.value)}>
                {QUESTION_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
            <label className="block md:col-span-2">
              <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]">所问之事（填写后触发 AI 解局，需在设置页配置）</span>
              <input className="field" value={goal} onChange={(e) => setGoal(e.target.value)}
                placeholder="如：这个项目能不能成？往哪个方位谈有利？" maxLength={200} />
            </label>
          </div>
          <label className="block">
            <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]">起局时间（留空 = 当前时辰）</span>
            <input className="field" type="text" value={timeInput} onChange={(e) => setTimeInput(e.target.value)}
              placeholder="如：2026-08-22 14:30" />
          </label>
          {err && <p role="alert" className="m-0 text-[var(--text-sm)] text-[var(--color-danger)]">{err}</p>}
          <button className="btn w-fit" disabled={busy} data-state={busy ? "loading" : undefined}>
            <span className="ms-icon" style={{ fontSize: 18 }}>{busy ? "hourglass_top" : "grid_view"}</span>
            {busy ? "起局中…" : "起局"}
          </button>
        </form>

        {busy && <AiProgress label="排局与解局" startedAt={startedAt} />}

        {c && (
          <div className="flex flex-col gap-[var(--space-lg)]" data-reveal>
            {/* 局信息条 */}
            <div className="panel p-[var(--space-md)] flex flex-wrap gap-[var(--space-md)] items-center">
              <span className="badge badge-ai">{c.dun_type} · {c.yuan} · 第{c.ju_number}局</span>
              <span className="badge">旬首 {c.xunshou}</span>
              {c.kongwang && <span className="badge">时旬空 {c.kongwang}</span>}
              {c.yima?.branch && <span className="badge">马星 {c.yima.branch}（{c.yima.palace}宫）</span>}
              <span className="badge">值符 {c.zhifu.star}（{c.zhifu.palace}宫）</span>
              <span className="badge">值使 {c.zhishi.door}（{c.zhishi.palace}宫）</span>
              <div className="ml-auto">
                <RecordVerify
                  source="qimen"
                  question={`${qtype}｜${goal || "未填写所问"}`}
                  summary={`${c.dun_type}·${c.yuan}·第${c.ju_number}局｜值符${c.zhifu.star}${c.zhifu.palace}宫 值使${c.zhishi.door}${c.zhishi.palace}宫${c.detected_patterns?.length ? "｜格局：" + c.detected_patterns.map((x) => x.name).join("、") : ""}`.slice(0, 300)}
                />
              </div>
            </div>

            {/* 九宫格 */}
            <div className="grid grid-cols-3 gap-[var(--space-2xs)] w-full max-w-[720px] mx-auto">
              {GRID_ORDER.map((no) => {
                const p = byNo.get(no);
                if (!p) return <div key={no} className="panel min-h-[150px]" />;
                const center = p.is_center || p.hosts_center;
                return (
                  <div key={no} className={`panel p-[var(--space-xs)] sm:p-[var(--space-sm)] min-h-[150px] sm:min-h-[180px] flex flex-col ${center ? "opacity-80" : ""}`}
                    style={center ? { background: "var(--color-surface-2)" } : undefined}>
                    <div className="flex justify-between items-baseline">
                      <span className="label-caps normal-case text-[var(--color-ink-3)]">{p.name}·{p.direction}</span>
                      <span className="label-caps normal-case text-[var(--color-ink-3)] opacity-60">{p.trigram}</span>
                    </div>
                    {p.god && <span className="badge mt-[var(--space-2xs)] self-start" style={{ background: "var(--primary-fixed)", color: "var(--color-primary)" }}>{p.god}</span>}
                    <div className="flex items-baseline justify-center gap-[var(--space-md)] mt-auto mb-auto">
                      <div className="text-center">
                        <div className="label-caps normal-case text-[var(--color-ink-3)]">天盘</div>
                        <div className="font-display text-[var(--text-2xl)] font-bold">{p.sky_stem ?? "—"}</div>
                      </div>
                      <div className="text-center">
                        <div className="label-caps normal-case text-[var(--color-ink-3)]">地盘</div>
                        <div className="font-display text-[var(--text-2xl)] font-bold text-[var(--color-ink-2)]">{p.earth_stem ?? "—"}</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-[var(--space-2xs)] justify-center">
                      {p.star && <span className="badge">{p.star}</span>}
                      {p.door && <span className="badge">{p.door}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="m-0 text-center text-[var(--text-xs)] text-[var(--color-ink-3)]">
              九宫按传统方位图排布：上为南（巽·离·坤），下为北（艮·坎·乾），左西右东
            </p>

            {/* 格局 */}
            {c.detected_patterns?.length > 0 && (
              <div className="panel p-[var(--space-md)]">
                <h2 className="!text-[var(--text-base)] mb-[var(--space-sm)]">格局提示</h2>
                <ul className="m-0 p-0 list-none flex flex-wrap gap-[var(--space-xs)]">
                  {c.detected_patterns.map((p, i) => (
                    <li key={i} className="badge">{p.name}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* AI 解局 */}
            {chart?.interpretation ? (
              <div className="glass-panel p-[var(--space-lg)]">
                <div className="flex items-center gap-[var(--space-xs)] mb-[var(--space-sm)]">
                  <span className="ms-icon text-[var(--color-primary)]">psychology</span>
                  <h2 className="!text-[var(--text-base)] m-0">解局</h2>
                </div>
                <p className="m-0 text-[var(--text-base)] font-display font-semibold text-[var(--color-primary)]">{chart.interpretation.summary?.core}</p>
                <p className="m-0 mt-[var(--space-2xs)] text-[var(--text-sm)]">倾向：{chart.interpretation.summary?.tendency}</p>
                <ul className="m-0 mt-[var(--space-sm)] p-0 list-none flex flex-col gap-[var(--space-2xs)]">
                  {chart.interpretation.analysis?.map((a, i) => (
                    <li key={i} className="text-[var(--text-sm)]"><b className="text-[var(--color-primary)]">{a.aspect}</b> — {a.text}</li>
                  ))}
                </ul>
              </div>
            ) : (
              chart?.note_interpretation && (
                <div className="alert">{chart.note_interpretation}</div>
              )
            )}
          </div>
        )}
      </main>
    </div>
  );
}
