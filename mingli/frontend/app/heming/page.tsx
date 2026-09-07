"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { api, ApiError, Person } from "@/lib/api";
import { useLoadReveal } from "@/lib/gsap";
import RecordVerify from "@/components/RecordVerify";

/* ── 类型 ─────────────────────────────────────────── */
interface ChartBrief { id: number; summary: { 四柱: Record<string, string>; 乾造坤造: string } }
interface Heming {
  summary: { compatibility: string; score_hint: string; highlight: string; risk: string };
  dimensions: { name: string; finding: string; weight: string }[];
  advice: string[]; disclaimer: string;
}
interface Zodiac {
  a: string; b: string; level: string; core: string; points: string[]; note: string;
}
interface Taohua {
  本命桃花位?: Record<string, string>;
  盘中桃花?: { 柱: string; 支: string; 含义: string }[];
  流年桃花?: { 年: number; 结论: string };
  note?: string; error?: string;
}
interface Stick {
  no: number; grade: string; grade_note: string; poem: string;
  interpretation: string; love_reading: string; drawn_at: string; generic?: boolean;
}

const TABS = [
  { key: "bazi", label: "八字合婚" },
  { key: "zodiac", label: "生肖配对" },
  { key: "taohua", label: "桃花运" },
  { key: "qian", label: "姻缘签" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const ZHI_OPTS: [string, string][] = [["子", "鼠"], ["丑", "牛"], ["寅", "虎"], ["卯", "兔"], ["辰", "龙"], ["巳", "蛇"], ["午", "马"], ["未", "羊"], ["申", "猴"], ["酉", "鸡"], ["戌", "狗"], ["亥", "猪"]];

export default function YinyuanPage() {
  const revealRef = useLoadReveal<HTMLDivElement>();
  const [tab, setTab] = useState<TabKey>("bazi");

  const [persons, setPersons] = useState<Person[]>([]);
  const [charts, setCharts] = useState<Record<number, ChartBrief[]>>({});

  // 八字合婚
  const [a, setA] = useState<number | null>(null);
  const [b, setB] = useState<number | null>(null);
  const [heming, setHeming] = useState<Heming | null>(null);
  // 生肖配对
  const [zA, setZA] = useState("子");
  const [zB, setZB] = useState("丑");
  const [zodiac, setZodiac] = useState<Zodiac | null>(null);
  // 桃花
  const [tPerson, setTPerson] = useState<number | null>(null);
  const [taohua, setTaohua] = useState<Taohua | null>(null);
  // 签
  const [qName, setQName] = useState("");
  const [qQuestion, setQQuestion] = useState("姻缘何时到来");
  const [stick, setStick] = useState<Stick | null>(null);

  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<Person[]>("/api/person").then(async (list) => {
      setPersons(list);
      const map: Record<number, ChartBrief[]> = {};
      await Promise.all(
        list.map(async (p) => {
          try {
            map[p.id] = await api.get<ChartBrief[]>(`/api/chart/person/${p.id}/all`);
          } catch {
            map[p.id] = [];
          }
        })
      );
      setCharts(map);
      const withCharts = list.filter((p) => (map[p.id] ?? []).length > 0);
      if (withCharts.length >= 2) {
        setA(map[withCharts[0].id][0].id);
        setB(map[withCharts[1].id][0].id);
      }
      if (withCharts.length >= 1) setTPerson(withCharts[0].id);
      if (list.length) setQName(list[0].name);
    });
  }, []);

  async function runBazi(e: FormEvent) {
    e.preventDefault();
    if (!a || !b || a === b) { setErr("请选择两个不同人物的命盘"); return; }
    setBusy(true); setErr(""); setHeming(null);
    try {
      setHeming(await api.post<Heming>("/api/reading/heming", { chart_a: a, chart_b: b }));
    } catch (e2) { setErr(e2 instanceof ApiError ? e2.message : String(e2)); } finally { setBusy(false); }
  }
  async function runZodiac(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(""); setZodiac(null);
    try {
      setZodiac(await api.post<Zodiac>("/api/yinyuan/zodiac", { a_year_zhi: zA, b_year_zhi: zB }));
    } catch (e2) { setErr(e2 instanceof ApiError ? e2.message : String(e2)); } finally { setBusy(false); }
  }
  async function runTaohua(e: FormEvent) {
    e.preventDefault();
    if (!tPerson) { setErr("请选择人物（需已排八字盘）"); return; }
    setBusy(true); setErr(""); setTaohua(null);
    try {
      setTaohua(await api.post<Taohua>(`/api/yinyuan/taohua/${tPerson}`, {}));
    } catch (e2) { setErr(e2 instanceof ApiError ? e2.message : String(e2)); } finally { setBusy(false); }
  }
  async function drawQian(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(""); setStick(null);
    try {
      setStick(await api.post<Stick>("/api/yinyuan/qian", { name: qName, question: qQuestion }));
    } catch (e2) { setErr(e2 instanceof ApiError ? e2.message : String(e2)); } finally { setBusy(false); }
  }

  const labelCls = "label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]";
  // 合婚下拉：每人只列最新一张命盘（历史多盘不再重复出现）
  const chartOptions = useMemo(
    () =>
      persons
        .map((p) => ({ p, c: (charts[p.id] ?? [])[0] }))
        .filter((x): x is { p: Person; c: ChartBrief } => !!x.c),
    [persons, charts]
  );

  return (
    <div ref={revealRef}>
      <main className="w-full max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-xl)] md:py-[var(--space-3xl)] flex flex-col gap-[var(--space-lg)]">
        <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--color-primary)] m-0" data-reveal>姻缘</h1>

        {/* Tabs */}
        <div className="segmented w-fit" role="tablist" data-reveal>
          {TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} aria-pressed={tab === t.key}
              onClick={() => { setTab(t.key); setErr(""); }}>{t.label}</button>
          ))}
        </div>

        {err && <div className="alert" role="alert">{err}</div>}

        {/* ── 八字合婚 ── */}
        {tab === "bazi" && (
          <section className="flex flex-col gap-[var(--space-lg)]" data-reveal>
            <form onSubmit={runBazi} className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-md)]">
              <div className="grid gap-[var(--space-md)] sm:grid-cols-2">
                <label className="block">
                  <span className={labelCls}>甲方命盘</span>
                  <select className="field" value={a ?? ""} onChange={(e) => setA(+e.target.value)} aria-label="甲方命盘">
                    <option value="">选择命盘</option>
                    {chartOptions.map(({ p, c }) => (
                      <option key={c.id} value={c.id}>{p.name}（{c.summary.乾造坤造} {Object.values(c.summary.四柱).join(" ")}）</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className={labelCls}>乙方命盘</span>
                  <select className="field" value={b ?? ""} onChange={(e) => setB(+e.target.value)} aria-label="乙方命盘">
                    <option value="">选择命盘</option>
                    {chartOptions.map(({ p, c }) => (
                      <option key={c.id} value={c.id}>{p.name}（{c.summary.乾造坤造} {Object.values(c.summary.四柱).join(" ")}）</option>
                    ))}
                  </select>
                </label>
              </div>
              <button className="btn w-fit" disabled={busy || !a || !b} data-state={busy ? "loading" : undefined}>
                {busy ? "合婚推算中…" : "开始合婚（AI）"}
              </button>
            </form>

            {heming && (
              <div className="flex flex-col gap-[var(--space-md)]">
                <div className="panel p-[var(--space-lg)]">
                  <h2 className="!text-[var(--text-base)] mb-[var(--space-sm)]">总评</h2>
                  <p className="m-0 text-[var(--text-lg)] font-display font-bold text-[var(--color-primary)]">{heming.summary.compatibility}</p>
                  <div className="grid gap-[var(--space-sm)] sm:grid-cols-2 mt-[var(--space-sm)] text-[var(--text-sm)]">
                    <p className="m-0"><b>相性：</b>{heming.summary.score_hint}</p>
                    <p className="m-0"><b>亮点：</b>{heming.summary.highlight}</p>
                    <p className="m-0 sm:col-span-2"><b>风险：</b>{heming.summary.risk}</p>
                  </div>
                </div>
                <div className="panel p-[var(--space-lg)]">
                  <h2 className="!text-[var(--text-base)] mb-[var(--space-sm)]">六维合参</h2>
                  <ul className="m-0 p-0 list-none grid gap-[var(--space-xs)]">
                    {heming.dimensions.map((d, i) => (
                      <li key={i} className="flex flex-wrap items-baseline gap-[var(--space-sm)]">
                        <span className="badge">{d.name} · {d.weight}</span>
                        <span className="text-[var(--text-sm)] flex-1 min-w-[200px]">{d.finding}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="panel p-[var(--space-lg)]">
                  <h2 className="!text-[var(--text-base)] mb-[var(--space-sm)]">建议</h2>
                  <ul className="m-0 pl-[var(--space-lg)] text-[var(--text-sm)] flex flex-col gap-[var(--space-2xs)]">
                    {heming.advice.map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                  <p className="m-0 mt-[var(--space-sm)] text-[var(--text-xs)] text-[var(--color-ink-3)]">{heming.disclaimer}</p>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ── 生肖配对 ── */}
        {tab === "zodiac" && (
          <section className="flex flex-col gap-[var(--space-lg)]" data-reveal>
            <form onSubmit={runZodiac} className="panel p-[var(--space-lg)] flex flex-wrap items-end gap-[var(--space-md)]">
              <label className="block">
                <span className={labelCls}>甲方生肖</span>
                <select className="field" value={zA} onChange={(e) => setZA(e.target.value)}>
                  {ZHI_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <span className="ms-icon text-[var(--color-ink-3)] pb-[var(--space-sm)]">favorite</span>
              <label className="block">
                <span className={labelCls}>乙方生肖</span>
                <select className="field" value={zB} onChange={(e) => setZB(e.target.value)}>
                  {ZHI_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <button className="btn" disabled={busy} data-state={busy ? "loading" : undefined}>配对</button>
            </form>
            {zodiac && (
              <div className="panel p-[var(--space-lg)] max-w-[640px]">
                <div className="flex items-baseline gap-[var(--space-sm)]">
                  <b className="font-display text-[var(--text-xl)]">{zodiac.a} × {zodiac.b}</b>
                  <span className="badge badge-ai">{zodiac.level}</span>
                </div>
                <p className="m-0 mt-[var(--space-sm)] text-[var(--text-base)]">{zodiac.core}</p>
                <ul className="m-0 mt-[var(--space-sm)] pl-[var(--space-lg)] text-[var(--text-sm)] flex flex-col gap-[var(--space-2xs)]">
                  {zodiac.points.map((p, i) => <li key={i}>{p}</li>)}
                </ul>
                <p className="m-0 mt-[var(--space-md)] text-[var(--text-xs)] text-[var(--color-ink-3)]">{zodiac.note}</p>
              </div>
            )}
          </section>
        )}

        {/* ── 桃花运 ── */}
        {tab === "taohua" && (
          <section className="flex flex-col gap-[var(--space-lg)]" data-reveal>
            <form onSubmit={runTaohua} className="panel p-[var(--space-lg)] flex flex-wrap items-end gap-[var(--space-md)]">
              <label className="block">
                <span className={labelCls}>选择人物（需已排八字盘）</span>
                <select className="field" value={tPerson ?? ""} onChange={(e) => setTPerson(+e.target.value)}>
                  <option value="">选择档案</option>
                  {persons.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <button className="btn" disabled={busy || !tPerson} data-state={busy ? "loading" : undefined}>分析桃花运</button>
            </form>
            {taohua && !taohua.error && (
              <div className="panel p-[var(--space-lg)] max-w-[720px] flex flex-col gap-[var(--space-md)]">
                <div>
                  <h2 className="!text-[var(--text-base)] mb-[var(--space-xs)]">本命桃花位</h2>
                  {Object.entries(taohua.本命桃花位 ?? {}).length === 0 ? (
                    <p className="m-0 text-[var(--text-sm)] text-[var(--color-ink-2)]">未起出桃花位</p>
                  ) : (
                    <ul className="m-0 p-0 list-none flex flex-col gap-[var(--space-2xs)] text-[var(--text-sm)]">
                      {Object.entries(taohua.本命桃花位 ?? {}).map(([k, v]) => <li key={k}><b className="text-[var(--color-primary)]">{k}</b>起：{v}</li>)}
                    </ul>
                  )}
                </div>
                {(taohua.盘中桃花 ?? []).length > 0 && (
                  <div>
                    <h2 className="!text-[var(--text-base)] mb-[var(--space-xs)]">盘中桃花</h2>
                    <ul className="m-0 p-0 list-none flex flex-col gap-[var(--space-2xs)] text-[var(--text-sm)]">
                      {taohua.盘中桃花!.map((t, i) => (
                        <li key={i}><span className="badge mr-[var(--space-xs)]">{t.柱}支 {t.支}</span>{t.含义}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {taohua.流年桃花 && (
                  <div className="bg-[var(--primary-fixed)] border-l-[3px] border-[var(--color-primary)] p-[var(--space-md)] rounded-[var(--radius-sm)]">
                    <b>{taohua.流年桃花.年}年流年桃花：</b>{taohua.流年桃花.结论}
                  </div>
                )}
                <p className="m-0 text-[var(--text-xs)] text-[var(--color-ink-3)]">{taohua.note}</p>
              </div>
            )}
          </section>
        )}

        {/* ── 姻缘签 ── */}
        {tab === "qian" && (
          <section className="flex flex-col gap-[var(--space-lg)]" data-reveal>
            <form onSubmit={drawQian} className="panel p-[var(--space-lg)] flex flex-wrap items-end gap-[var(--space-md)] max-w-[720px]">
              <label className="block">
                <span className={labelCls}>称呼</span>
                <input className="field" value={qName} onChange={(e) => setQName(e.target.value)} maxLength={40} required />
              </label>
              <label className="block flex-1 min-w-[200px]">
                <span className={labelCls}>所问姻缘</span>
                <input className="field" value={qQuestion} onChange={(e) => setQQuestion(e.target.value)} maxLength={100} required />
              </label>
              <button className="btn" disabled={busy} data-state={busy ? "loading" : undefined}>
                <span className="ms-icon" style={{ fontSize: 18 }}>casino</span>
                {busy ? "摇签中…" : "求签"}
              </button>
            </form>
            <p className="m-0 text-[var(--text-xs)] text-[var(--color-ink-3)] max-w-[720px]">
              签由「称呼 + 所问 + 当前时辰」确定 —— 同一时辰内重抽不变，换时辰或改所问才会换签。
            </p>

            {stick && (
              <div className="panel p-[var(--space-2xl)] max-w-[560px] mx-auto text-center relative overflow-hidden">
                <div className="absolute -right-16 -top-16 w-48 h-48 rounded-full blur-3xl pointer-events-none" style={{ background: "var(--primary-fixed)", opacity: 0.4 }} />
                <span className="badge badge-ai">第{stick.no}签 · {stick.grade}签</span>
                <p className="m-0 mt-[var(--space-xs)] text-[var(--text-xs)] text-[var(--color-ink-3)]">{stick.grade_note}</p>
                <div className="font-display text-[var(--text-lg)] leading-loose mt-[var(--space-lg)] relative z-10 whitespace-pre-line">{stick.poem}</div>
                <div className="mt-[var(--space-lg)] pt-[var(--space-md)] border-t border-[var(--color-border)] text-left flex flex-col gap-[var(--space-xs)] relative z-10">
                  <p className="m-0 text-[var(--text-sm)]"><b className="text-[var(--color-primary)]">签解：</b>{stick.interpretation}{stick.generic ? <span className="text-[var(--color-ink-3)]">（按签级通解）</span> : null}</p>
                  <p className="m-0 text-[var(--text-sm)]"><b className="text-[var(--color-primary)]">姻缘解读：</b>{stick.love_reading}{stick.generic ? <span className="text-[var(--color-ink-3)]">（按签级通解）</span> : null}</p>
                  <p className="m-0 text-[var(--text-xs)] text-[var(--color-ink-3)]">抽取于 {stick.drawn_at}。同一时辰重抽不变，给缘分一点时间。</p>
                  <div className="flex justify-end">
                    <RecordVerify
                      source="heming"
                      question={`${qName} 问姻缘：${qQuestion}`}
                      summary={`第${stick.no}签·${stick.grade}｜${stick.interpretation.slice(0, 120)}`.slice(0, 300)}
                    />
                  </div>
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
