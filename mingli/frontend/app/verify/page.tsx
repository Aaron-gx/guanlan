"use client";

import { FormEvent, useEffect, useState } from "react";
import { api, Person } from "@/lib/api";
import { useLoadReveal } from "@/lib/gsap";
import { formatCnDate } from "@/lib/format";

interface Prediction {
  id: number; chart_id: number | null; person: string; source?: string;
  content: {
    window?: string; theme?: string; discriminate_year?: number | string; falsifier?: string;
    question?: string; summary?: string;
  };
  content_hash: string; status: string; locked_at: string;
  verdicts: { verdict: string; note: string; at: string }[];
}

const SOURCE_LABEL: Record<string, string> = {
  liuyao: "六爻", meihua: "梅花易数", qimen: "奇门遁甲",
  heming: "姻缘签", fengshui: "风水", chart: "八字深读",
};
interface Experience { id: number; year: number; domain: string; event: string }

const VERDICT_OPTS: [string, string][] = [
  ["hit", "命中"], ["partial", "部分命中"], ["miss", "未命中"], ["unknown", "未知"],
];

const VERDICT_STYLE: Record<string, { bg: string; fg: string }> = {
  命中: { bg: "var(--primary-fixed)", fg: "var(--color-primary)" },
  部分命中: { bg: "var(--color-surface-3)", fg: "var(--color-ink)" },
  未命中: { bg: "var(--color-danger-tint)", fg: "var(--color-danger)" },
  未知: { bg: "var(--color-surface-2)", fg: "var(--color-ink-3)" },
};

export default function VerifyPage() {
  const revealRef = useLoadReveal<HTMLDivElement>();
  const [preds, setPreds] = useState<Prediction[] | null>(null);
  const [persons, setPersons] = useState<Person[]>([]);
  const [expPerson, setExpPerson] = useState<number | null>(null);
  const [exps, setExps] = useState<Experience[] | null>(null);
  const [expYear, setExpYear] = useState(new Date().getFullYear());
  const [expDomain, setExpDomain] = useState("事业");
  const [expEvent, setExpEvent] = useState("");
  const [judgeNote, setJudgeNote] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);

  function loadPreds() {
    api.get<Prediction[]>("/api/verify/predictions").then(setPreds);
  }
  useEffect(() => {
    loadPreds();
    api.get<Person[]>("/api/person").then((l) => {
      setPersons(l);
      if (l.length) setExpPerson(l[0].id);
    });
  }, []);
  useEffect(() => {
    if (expPerson == null) return;
    setExps(null);
    api.get<Experience[]>(`/api/verify/experience/${expPerson}`).then(setExps).catch(() => setExps([]));
  }, [expPerson]);

  async function addExperience(e: FormEvent) {
    e.preventDefault();
    if (!expPerson) return;
    setBusy(true);
    try {
      await api.post("/api/verify/experience", {
        person_id: expPerson, year: expYear, domain: expDomain, event: expEvent,
      });
      setExpEvent("");
      setExps(await api.get<Experience[]>(`/api/verify/experience/${expPerson}`));
    } finally {
      setBusy(false);
    }
  }

  async function judge(pid: number, verdict: string) {
    setBusy(true);
    try {
      await api.post("/api/verify/judge", {
        prediction_id: pid, verdict, note: judgeNote[pid] ?? "",
      });
      loadPreds();
    } finally {
      setBusy(false);
    }
  }

  const hit = preds?.filter((p) => p.verdicts.some((v) => v.verdict === "命中")).length ?? 0;
  const judged = preds?.filter((p) => p.verdicts.length > 0).length ?? 0;

  return (
    <div ref={revealRef}>
      <main className="w-full max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-xl)] md:py-[var(--space-3xl)] flex flex-col gap-[var(--space-lg)]">
        {/* 页头 + 人物选择 + 统计 */}
        <div className="flex flex-wrap items-center justify-between gap-[var(--space-md)]" data-reveal>
          <div className="flex flex-wrap items-center gap-[var(--space-md)]">
            <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--color-primary)] m-0">验证本</h1>
            {persons.length > 0 && (
              <div className="flex items-center gap-[var(--space-xs)]">
                <span className="label-caps text-[var(--color-ink-3)]">经历归属</span>
                <div className="flex flex-wrap gap-[var(--space-2xs)]">
                  {persons.map((p) => (
                    <button
                      key={p.id}
                      className="badge cursor-pointer"
                      aria-pressed={expPerson === p.id}
                      onClick={() => setExpPerson(p.id)}
                      style={expPerson === p.id ? { background: "var(--primary-fixed)", color: "var(--color-primary)" } : undefined}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          {preds && preds.length > 0 && (
            <div className="flex gap-[var(--space-md)]">
              <div className="panel px-[var(--space-md)] py-[var(--space-xs)] flex items-baseline gap-[var(--space-2xs)]">
                <span className="font-display !text-[var(--text-xl)] font-bold text-[var(--color-primary)]">{judged}</span>
                <span className="text-[var(--color-ink-3)]">/ {preds.length} 已裁决</span>
              </div>
              <div className="panel px-[var(--space-md)] py-[var(--space-xs)] flex items-baseline gap-[var(--space-2xs)]">
                <span className="font-display !text-[var(--text-xl)] font-bold text-[var(--color-primary)]">{hit}</span>
                <span className="text-[var(--color-ink-3)]">命中</span>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[var(--space-lg)]">
          {/* 左：预注册预测 */}
          <section data-reveal>
            <h2 className="!text-[var(--text-xl)] text-[var(--color-primary)] mb-[var(--space-md)] m-0">预注册预测</h2>
            {preds === null && <p className="text-[var(--text-sm)] text-[var(--color-ink-3)]">读取中…</p>}
            {preds?.length === 0 && (
              <div className="panel p-[var(--space-lg)]">
                <p className="m-0 text-[var(--text-sm)] text-[var(--color-ink-2)]">
                  还没有预测。八字盘「AI 深读」会自动锁定到这里；六爻 / 梅花 / 奇门 / 姻缘签的结果页也可点「记入验证本」一键预注册。
                </p>
              </div>
            )}
            <ul className="list-none p-0 m-0 grid gap-[var(--space-md)]">
              {preds?.map((p) => {
                const last = p.verdicts[p.verdicts.length - 1];
                const vs = last ? VERDICT_STYLE[last.verdict] ?? VERDICT_STYLE.未知 : null;
                return (
                  <li key={p.id} className="panel p-[var(--space-md)]">
                    <div className="flex flex-wrap items-center justify-between gap-[var(--space-xs)]">
                      <span className="flex items-center gap-[var(--space-2xs)]">
                        <span className="font-display font-bold text-[var(--color-primary)]">{p.person}</span>
                        {p.source && p.source !== "chart" && (
                          <span className="badge badge-ai">{SOURCE_LABEL[p.source] ?? p.source}</span>
                        )}
                      </span>
                      {vs ? (
                        <span className="badge" style={{ background: vs.bg, color: vs.fg }}>{last.verdict}</span>
                      ) : (
                        <span className="badge">待验证 · #{p.content_hash.slice(0, 6)}</span>
                      )}
                    </div>
                    {p.content.question ? (
                      <>
                        <p className="mt-[var(--space-xs)] mb-[var(--space-2xs)] text-[var(--text-sm)]">
                          所问：<b>{p.content.question}</b>
                        </p>
                        <p className="m-0 text-[0.8125rem] text-[var(--color-ink-2)] leading-relaxed">断语：{p.content.summary}</p>
                      </>
                    ) : (
                      <>
                        <p className="mt-[var(--space-xs)] mb-[var(--space-2xs)] text-[var(--text-sm)]">
                          窗口 <b>{p.content.window ?? "—"}</b>：{p.content.theme ?? "—"}
                          {p.content.discriminate_year ? <span className="text-[var(--color-ink-3)]">（判别年份 {p.content.discriminate_year}）</span> : null}
                        </p>
                        {p.content.falsifier && (
                          <p className="m-0 text-[0.8125rem] text-[var(--color-ink-3)]">推翻条件：{p.content.falsifier}</p>
                        )}
                      </>
                    )}
                    <p className="m-0 mt-[var(--space-2xs)] text-[0.75rem] text-[var(--color-ink-3)]">锁定于 {formatCnDate(p.locked_at)}</p>

                    {p.verdicts.length > 0 ? (
                      <ul className="m-0 mt-[var(--space-xs)] p-0 list-none flex flex-col gap-[var(--space-2xs)]">
                        {p.verdicts.map((v, i) => (
                          <li key={i} className="text-[var(--text-sm)]">
                            <b style={{ color: (VERDICT_STYLE[v.verdict] ?? VERDICT_STYLE.未知).fg }}>[{v.verdict}]</b>{" "}
                            {v.note}（{formatCnDate(v.at)}）
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="mt-[var(--space-xs)] flex flex-wrap items-center gap-[var(--space-2xs)]">
                        <input
                          className="field !h-8 flex-1 min-w-[140px]"
                          placeholder="裁决说明（可选）"
                          value={judgeNote[p.id] ?? ""}
                          onChange={(e) => setJudgeNote({ ...judgeNote, [p.id]: e.target.value })}
                        />
                        {VERDICT_OPTS.map(([v, label]) => (
                          <button key={v} className="btn btn-ghost !h-8 !px-[var(--space-xs)] !text-[0.8125rem]" disabled={busy}
                            onClick={() => judge(p.id, v)}>
                            {label}
                          </button>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* 右：人生经历 */}
          <section data-reveal>
            <h2 className="!text-[var(--text-xl)] text-[var(--color-primary)] mb-[var(--space-md)] m-0">
              人生经历{expPerson ? ` · ${persons.find((x) => x.id === expPerson)?.name ?? ""}` : ""}
            </h2>
            {expPerson && (
              <form onSubmit={addExperience} className="panel p-[var(--space-md)] mb-[var(--space-md)]">
                <div className="grid gap-[var(--space-sm)] grid-cols-[84px_1fr] md:grid-cols-[84px_96px_1fr_auto] items-end">
                  <label className="block">
                    <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">年份</span>
                    <input type="number" className="field" value={expYear} min={1900} max={2100}
                      onChange={(e) => setExpYear(+e.target.value)} required />
                  </label>
                  <label className="block">
                    <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">领域</span>
                    <select className="field" value={expDomain} onChange={(e) => setExpDomain(e.target.value)}>
                      {["事业", "财富", "婚恋", "身心", "人际", "学业", "其他"].map((d) => <option key={d}>{d}</option>)}
                    </select>
                  </label>
                  <label className="block col-span-2 md:col-span-1">
                    <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">事件</span>
                    <input className="field" value={expEvent} onChange={(e) => setExpEvent(e.target.value)}
                      placeholder="如：换工作/结婚/搬家…" minLength={2} required />
                  </label>
                  <button className="btn col-span-2 md:col-span-1 justify-self-start md:justify-self-auto" disabled={busy} data-state={busy ? "loading" : undefined}>记一笔</button>
                </div>
              </form>
            )}
            {exps && exps.length > 0 && (
              <ul className="list-none p-0 m-0 relative ml-[6px] border-l border-[var(--color-border-strong)] pl-[var(--space-md)] grid gap-[var(--space-xs)]">
                {exps.map((e) => (
                  <li key={e.id} className="relative">
                    <span className="absolute left-[calc(-1*var(--space-md)-10px)] top-[10px] w-[8px] h-[8px] rounded-full bg-[var(--color-primary)]" />
                    <div className="panel p-[var(--space-xs)] px-[var(--space-sm)] flex items-baseline gap-[var(--space-sm)]">
                      <b className="font-display text-[var(--color-primary)] data-mono">{e.year}</b>
                      <span className="badge">{e.domain}</span>
                      <span className="text-[var(--text-sm)]">{e.event}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {exps && exps.length === 0 && (
              <p className="text-[var(--text-sm)] text-[var(--color-ink-3)]">还没有经历记录。</p>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
