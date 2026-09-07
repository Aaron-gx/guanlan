"use client";

import { FormEvent, useState } from "react";
import { api, ApiError } from "@/lib/api";
import AiProgress from "@/components/AiProgress";
import RecordVerify from "@/components/RecordVerify";

interface Gua {
  name: string; up: string; down: string; up_symbol: string; down_symbol: string; up_wuxing?: string; down_wuxing?: string;
}
interface MeihuaGua {
  method: string; source: string; question: string;
  本卦: Gua; 互卦: Gua; 变卦: Gua;
  动爻: number; 动爻位置: string;
  体卦: { 卦: string; 五行: string }; 用卦: { 卦: string; 五行: string };
  体用关系: string; 断语: string; note: string;
  interpretation?: {
    summary?: { question_focus?: string; core?: string; tendency?: string };
    analysis?: { aspect: string; text: string }[];
    advice?: string[];
  } | null;
  note_interpretation?: string;
}

function GuaCard({ label, gua, accent }: { label: string; gua: Gua; accent?: boolean }) {
  return (
    <div
      className="panel p-[var(--space-md)] text-center flex flex-col gap-[var(--space-2xs)]"
      style={accent ? { borderLeft: "3px solid var(--color-primary)" } : undefined}
    >
      <span className="label-caps normal-case text-[var(--color-ink-3)]">{label}</span>
      <div className="font-display text-[var(--text-3xl)] leading-tight">{gua.up_symbol}</div>
      <div className="font-display text-[var(--text-3xl)] leading-tight">{gua.down_symbol}</div>
      <b className="font-display text-[var(--text-base)] text-[var(--color-primary)]">{gua.name}</b>
      <span className="text-[var(--text-xs)] text-[var(--color-ink-3)]">{gua.up}上{gua.down}下{gua.up_wuxing ? ` · ${gua.up_wuxing}${gua.down_wuxing}` : ""}</span>
    </div>
  );
}

export default function MeihuaPage() {
  const [method, setMethod] = useState<"time" | "numbers">("time");
  const [question, setQuestion] = useState("");
  const [numA, setNumA] = useState("");
  const [numB, setNumB] = useState("");
  const [gua, setGua] = useState<MeihuaGua | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [startedAt, setStartedAt] = useState(0);

  async function cast(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setStartedAt(Date.now());
    try {
      const body: Record<string, unknown> = { method, question };
      if (method === "numbers") body.numbers = [Number(numA), Number(numB)];
      setGua(await api.post<MeihuaGua>("/api/meihua/qigua", body));
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : String(e2));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="w-full max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-xl)] md:py-[var(--space-3xl)] flex flex-col gap-[var(--space-lg)]">
      <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--color-primary)] m-0">梅花易数</h1>

      <form onSubmit={cast} className="panel p-[var(--space-lg)] flex flex-wrap items-end gap-[var(--space-md)]">
        <label className="block flex-1 min-w-[240px]">
          <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]">所问之事</span>
          <input className="field" value={question} onChange={(e) => setQuestion(e.target.value)}
            placeholder="如：这次合作能不能成？" required maxLength={100} />
        </label>
        <div>
          <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]">起卦方式</span>
          <div className="segmented w-fit">
            <button type="button" aria-pressed={method === "time"} onClick={() => setMethod("time")}>时间起卦</button>
            <button type="button" aria-pressed={method === "numbers"} onClick={() => setMethod("numbers")}>报两数</button>
          </div>
        </div>
        {method === "numbers" && (
          <div className="flex gap-[var(--space-sm)]">
            <label className="block w-[110px]">
              <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">第一数（上）</span>
              <input type="number" min={1} className="field" value={numA} onChange={(e) => setNumA(e.target.value)} required />
            </label>
            <label className="block w-[110px]">
              <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">第二数（下）</span>
              <input type="number" min={1} className="field" value={numB} onChange={(e) => setNumB(e.target.value)} required />
            </label>
          </div>
        )}
        <button className="btn" disabled={busy} data-state={busy ? "loading" : undefined}>
          <span className="ms-icon" style={{ fontSize: 18 }}>{busy ? "hourglass_top" : "casino"}</span>
          {busy ? "起卦中…" : "起卦"}
        </button>
      </form>

      {err && <div className="alert" role="alert">{err}</div>}

      {busy && <AiProgress label="起卦与解卦" startedAt={startedAt} />}

      {gua && (
        <div className="grid grid-cols-1 lg:grid-cols-[400px_1fr] gap-[var(--space-lg)] items-start">
          {/* 左：卦象（本互变竖排）+ 体用 */}
          <div className="flex flex-col gap-[var(--space-md)]">
            <GuaCard label="本卦（事之始）" gua={gua.本卦} accent />
            <GuaCard label="互卦（过程）" gua={gua.互卦} />
            <GuaCard label="变卦（结果）" gua={gua.变卦} />
          </div>

          {/* 右：断语 + AI 解卦 */}
          <div className="flex flex-col gap-[var(--space-md)]">
            <div className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-xs)]">
              <p className="m-0 text-[var(--text-xs)] text-[var(--color-ink-3)]">{gua.source} · 动爻：{gua.动爻位置}（第{gua.动爻}爻）</p>
              <div className="flex flex-wrap gap-[var(--space-xs)] items-center">
                <span className="badge">体卦 {gua.体卦.卦}（{gua.体卦.五行}）</span>
                <span className="badge">用卦 {gua.用卦.卦}（{gua.用卦.五行}）</span>
                <span className="badge badge-ai">{gua.体用关系}</span>
              </div>
              <p className="m-0 text-[var(--text-lg)] font-display font-semibold text-[var(--color-primary)]">{gua.断语}</p>
              <p className="m-0 text-[var(--text-xs)] text-[var(--color-ink-3)]">{gua.note}</p>
              <div className="flex justify-end pt-[var(--space-2xs)]">
                <RecordVerify
                  source="meihua"
                  question={gua.question || question || "未填写所问之事"}
                  summary={`本卦${gua.本卦.name ?? ""}→变卦${gua.变卦.name ?? ""}｜体${gua.体卦.卦}用${gua.用卦.卦}·${gua.体用关系}｜动爻${gua.动爻位置}｜断语：${gua.断语}`.slice(0, 300)}
                />
              </div>
            </div>

            {gua.interpretation ? (
              <div className="glass-panel p-[var(--space-lg)] flex flex-col gap-[var(--space-2xs)]">
                <div className="flex items-center gap-[var(--space-xs)] mb-[var(--space-2xs)]">
                  <span className="ms-icon text-[var(--color-primary)]">psychology</span>
                  <h2 className="!text-[var(--text-base)] m-0">解卦</h2>
                </div>
                <p className="m-0 text-[var(--text-base)] font-display font-semibold text-[var(--color-primary)]">{gua.interpretation.summary?.core}</p>
                <p className="m-0 text-[var(--text-sm)]">倾向：{gua.interpretation.summary?.tendency}</p>
                <ul className="m-0 mt-[var(--space-xs)] p-0 list-none flex flex-col gap-[var(--space-2xs)]">
                  {gua.interpretation.analysis?.map((a, i) => (
                    <li key={i} className="text-[var(--text-sm)]"><b className="text-[var(--color-primary)]">{a.aspect}</b> — {a.text}</li>
                  ))}
                </ul>
              </div>
            ) : gua.note_interpretation ? (
              <div className="alert">{gua.note_interpretation}</div>
            ) : null}
          </div>
        </div>
      )}
    </main>
  );
}
