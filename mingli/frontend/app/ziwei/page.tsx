"use client";

import { useEffect, useState } from "react";
import { astro } from "iztro";

type FunctionalAstrolabe = ReturnType<typeof astro.bySolar>;
import { api, BaziChart, Person } from "@/lib/api";
import { useLoadReveal, usePillarReveal } from "@/lib/gsap";
import { zhiWx, WX_COLOR } from "@/components/wuxing";

interface Star { name: string; type: string; scope?: string; brightness?: string; mutagen?: string }
interface Palace {
  index: number; name: string; earthlyBranch: string; heavenlyStem: string;
  majorStars: Star[]; minorStars: Star[]; adjectiveStars: Star[];
  changsheng12?: string; boshi12?: string;
  isBodyPalace: boolean; isOriginalPalace: boolean;
  decadal?: { range?: [number, number] };
}
interface AstrolabeInfo {
  solarDate: string; lunarDate: string; chineseDate?: string;
  time?: string; timeRange?: string; zodiac?: string; sign?: string;
  soul?: string; body?: string; fiveElementsClass?: string;
}

/** 传统命盘 4×4 排布：外圈十二宫顺时针，中宫 2×2 为基本信息 */
const GRID_ORDER = ["巳", "午", "未", "申", "辰", "", "", "酉", "卯", "", "", "戌", "寅", "丑", "子", "亥"];

/** 四化 → 色（禄=进财绿 / 权=强势蓝 / 科=名声金 / 忌=损耗红） */
const MUTAGEN_COLOR: Record<string, { fg: string; bg: string }> = {
  禄: { fg: "var(--wood)", bg: "var(--wood-bg)" },
  权: { fg: "var(--water)", bg: "var(--water-bg)" },
  科: { fg: "var(--gold)", bg: "var(--gold-bg)" },
  忌: { fg: "var(--fire)", bg: "var(--fire-bg)" },
};

/** 单个宫位格（模块级组件：避免随父组件渲染重建导致 remount） */
function PalaceCell({ p }: { p: Palace }) {
  const stars = p.majorStars;
  return (
    <div
      data-pillar
      className="panel p-[var(--space-2xs)_var(--space-xs)] sm:p-[var(--space-xs)] min-h-[128px] sm:min-h-[168px] flex flex-col"
      style={p.isBodyPalace ? { borderColor: "var(--brand)", background: "var(--color-surface-2)" } : undefined}
    >
      {/* 宫名 + 干支 + 大限 */}
      <div className="flex items-baseline justify-between gap-[4px] border-b border-[var(--border-soft)] pb-[2px]">
        <span className="font-display font-semibold text-[var(--text-sm)] text-[var(--color-primary)] whitespace-nowrap">
          {p.name}
          {p.isBodyPalace && <span className="text-[0.625rem] font-normal text-[var(--gold)]"> 身</span>}
          {p.isOriginalPalace && <span className="text-[0.625rem] font-normal text-[var(--ink-light)]"> 来因</span>}
        </span>
        <span className="text-[0.6875rem] text-[var(--color-ink-2)] whitespace-nowrap">
          <span style={{ color: WX_COLOR[zhiWx(p.earthlyBranch)] }} className="font-display">{p.earthlyBranch}</span>
          {p.heavenlyStem}
          {p.decadal?.range && <span className="text-[var(--color-ink-3)]"> · {p.decadal.range[0]}–{p.decadal.range[1]}</span>}
        </span>
      </div>

      {/* 主星（带亮度 + 四化） */}
      <div className="flex flex-col gap-[1px] mt-[4px]">
        {stars.length === 0 && <span className="text-[0.6875rem] text-[var(--color-ink-3)]">空宫</span>}
        {stars.map((s, i) => (
          <span key={i} className="flex items-baseline gap-[3px] leading-[1.5]">
            <b className="font-display font-semibold text-[var(--text-sm)] text-[var(--color-primary)]">{s.name}</b>
            {s.brightness && <span className="text-[0.625rem] text-[var(--color-ink-3)]">{s.brightness}</span>}
            {s.mutagen && (
              <span
                className="text-[0.5625rem] w-[13px] h-[13px] inline-flex items-center justify-center rounded-[2px] shrink-0 self-center"
                style={{ color: MUTAGEN_COLOR[s.mutagen]?.fg, background: MUTAGEN_COLOR[s.mutagen]?.bg }}
              >
                {s.mutagen}
              </span>
            )}
          </span>
        ))}
      </div>

      {/* 辅星 */}
      <div className="text-[0.6875rem] leading-[1.5] text-[var(--color-ink-2)] mt-[2px]">
        {p.minorStars.filter((s) => s.name).map((s, i) => (
          <span key={i}>{s.name} </span>
        ))}
      </div>
      {/* 杂耀 + 长生十二神 */}
      {p.adjectiveStars?.length > 0 && (
        <div className="text-[0.5625rem] leading-[1.5] text-[var(--color-ink-3)] mt-auto">
          {p.adjectiveStars.filter((s) => s.name).slice(0, 6).map((s, i) => (
            <span key={i}>{s.name} </span>
          ))}
        </div>
      )}
      {p.changsheng12 && (
        <div className="text-[0.5625rem] text-[var(--color-ink-3)] mt-[1px]">{p.changsheng12}</div>
      )}
    </div>
  );
}

export default function ZiweiPage() {
  const revealRef = useLoadReveal<HTMLDivElement>();
  const gridRef = usePillarReveal<HTMLDivElement>();
  const [persons, setPersons] = useState<Person[]>([]);
  const [pid, setPid] = useState<number | null>(null);
  const [base, setBase] = useState<BaziChart | null>(null); // 取八字盘的标准化出生数据
  const [astrolabe, setAstrolabe] = useState<FunctionalAstrolabe | null>(null);
  const [saved, setSaved] = useState(false);
  const [palaceResult, setPalaceResult] = useState<{
    summary?: { core?: string; pattern?: string; tendency?: string };
    analysis?: { aspect: string; text: string }[];
    advice?: string[];
  } | null>(null);
  const [palaceBusy, setPalaceBusy] = useState(false);
  const [overallResult, setOverallResult] = useState<{
    summary?: { core?: string; pattern?: string; tendency?: string };
    analysis?: { aspect: string; text: string }[];
    advice?: string[];
    disclaimer?: string;
  } | null>(null);
  const [overallBusy, setOverallBusy] = useState(false);
  const [overallFocus, setOverallFocus] = useState("");
  const [err, setErr] = useState("");

  async function palaceReading() {
    if (!pid) return;
    setPalaceBusy(true);
    setErr("");
    try {
      setPalaceResult(await api.post<NonNullable<typeof palaceResult>>("/api/reading/ziwei-marriage", { person_id: pid }));
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    } finally {
      setPalaceBusy(false);
    }
  }

  async function overallReading() {
    if (!pid) return;
    setOverallBusy(true);
    setErr("");
    try {
      setOverallResult(await api.post<NonNullable<typeof overallResult>>("/api/reading/ziwei", { person_id: pid, focus: overallFocus }));
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    } finally {
      setOverallBusy(false);
    }
  }

  useEffect(() => {
    api.get<Person[]>("/api/person").then((list) => {
      setPersons(list);
      if (list.length) setPid((prev) => prev ?? list[0].id);
    });
  }, []);

  useEffect(() => {
    if (pid == null) return;
    setErr("");
    setAstrolabe(null);
    setSaved(false);
    api
      .get<BaziChart[]>(`/api/chart/person/${pid}/all` as never)
      .catch(() => [])
      .then(async (briefs) => {
        // 取最新八字盘（system=bazi）
        const ids: number[] = (briefs as unknown as { id: number }[]).map((x) => x.id);
        for (const id of ids) {
          const c = await api.get<BaziChart>(`/api/chart/${id}`);
          if (c.system === "bazi") {
            setBase(c);
            return;
          }
        }
        setBase(null);
        setErr("该人物还没有八字盘（紫微需要先排八字以复用真太阳时口径）");
      });
  }, [pid]);

  useEffect(() => {
    if (!base) return;
    try {
      const n = base.input_normalized;
      const dt = String(n.true_solar_datetime);
      const y = +dt.slice(0, 4), m = +dt.slice(5, 7), d = +dt.slice(8, 10);
      const hour = n.true_solar_hour ?? +dt.slice(11, 13);
      const branches = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
      let timeIndex = branches.indexOf(n.hour_branch);
      if (timeIndex === 0 && hour === 23) timeIndex = 12; // 晚子时
      const gender = base.input_raw.gender === "female" ? "女" : "男";
      const ab = astro.bySolar(`${y}-${m}-${d}`, timeIndex, gender);
      setAstrolabe(ab);
    } catch (e) {
      setErr("紫微排盘失败：" + String((e as Error).message ?? e));
    }
  }, [base]);

  async function save() {
    if (!astrolabe || !base) return;
    try {
      await api.post("/api/chart/custom", {
        person_id: pid,
        system: "ziwei",
        engine_name: "iztro",
        engine_version: "latest",
        input_raw: {
          ...base.input_raw,
          说明: "时间口径复用八字盘的后端标准化真太阳时",
        },
        input_normalized: base.input_normalized,
        chart: JSON.parse(
          JSON.stringify(astrolabe, (key, value) =>
            typeof value === "function" ? undefined : value
          )
        ),
      });
      setSaved(true);
    } catch (e) {
      setErr("保存失败：" + String((e as Error).message ?? e));
    }
  }

  const palaces = (astrolabe?.palaces ?? []) as unknown as Palace[];
  const info = astrolabe as unknown as AstrolabeInfo | null;

  return (
    <div ref={revealRef}>
      <main className="w-full max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-xl)] md:py-[var(--space-3xl)] flex flex-col gap-[var(--space-lg)]">
        {/* 标题 + 人物切换 */}
        <div className="flex flex-wrap items-center justify-between gap-[var(--space-sm)]" data-reveal>
          <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--color-primary)] m-0">紫微斗数</h1>
          {persons.length > 0 && (
            <div className="flex flex-wrap gap-[var(--space-2xs)]">
              {persons.map((p) => (
                <button
                  key={p.id}
                  className="badge cursor-pointer"
                  aria-pressed={pid === p.id}
                  onClick={() => setPid(p.id)}
                  style={pid === p.id ? { background: "var(--primary-fixed)", color: "var(--color-primary)" } : undefined}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {err && <div className="alert" role="alert">{err}</div>}

        {!astrolabe && !err && <p className="text-[var(--text-sm)] text-[var(--color-ink-3)]">排盘中…（需先在「排盘」建八字盘）</p>}

        {astrolabe && info && (
          <>
            {/* 盘基信息条 + 操作 */}
            <div className="panel p-[var(--space-md)] flex flex-wrap items-center justify-between gap-[var(--space-sm)]" data-reveal>
              <div className="flex flex-wrap items-baseline gap-x-[var(--space-md)] gap-y-[var(--space-2xs)] text-[var(--text-sm)]">
                <b className="font-display text-[var(--text-base)] text-[var(--color-primary)]">{base?.person?.name}</b>
                <span className="text-[var(--color-ink-2)]">
                  {base?.input_raw.gender === "female" ? "坤造" : "乾造"} · {info.zodiac}年 {info.sign}
                </span>
                <span className="text-[var(--color-ink-2)]">阳历 {info.solarDate}</span>
                <span className="text-[var(--color-ink-2)]">农历 {info.lunarDate} {info.time}时（{info.timeRange}）</span>
                <span className="text-[var(--color-ink-2)]">真太阳时口径 {String(base?.input_normalized.true_solar_datetime).slice(0, 16)}</span>
              </div>
              <div className="flex gap-[var(--space-xs)] flex-wrap">
                <button className="btn btn-ghost !h-9" onClick={save} disabled={saved}>
                  {saved ? "已存档 ✓" : "存入命盘库"}
                </button>
                <button className="btn !h-9" onClick={overallReading} disabled={overallBusy || !saved} title={saved ? "" : "先存档后再解读"}>
                  <span className="ms-icon" style={{ fontSize: 16 }}>{overallBusy ? "hourglass_top" : "auto_awesome"}</span>
                  {overallBusy ? "全盘解读中…" : "AI 全盘解读"}
                </button>
                <button className="btn !h-9" onClick={palaceReading} disabled={palaceBusy || !saved} title={saved ? "" : "先存档后再深读"}>
                  <span className="ms-icon" style={{ fontSize: 16 }}>{palaceBusy ? "hourglass_top" : "favorite"}</span>
                  {palaceBusy ? "深读中…" : "夫妻宫深读"}
                </button>
              </div>
            </div>

            {/* AI 全盘解读（白话向） */}
            <div className="glass-panel p-[var(--space-lg)]" data-reveal>
              <div className="flex flex-wrap items-center gap-[var(--space-xs)] mb-[var(--space-sm)]">
                <span className="ms-icon text-[var(--color-primary)]">auto_awesome</span>
                <h2 className="!text-[var(--text-base)] m-0">AI 全盘解读</h2>
                <span className="text-[var(--text-xs)] text-[var(--color-ink-3)]">看不懂盘面？让 AI 用白话讲一遍：命宫性格、事业财帛、感情、当前大限</span>
              </div>
              {!overallResult && !overallBusy && (
                <div className="flex flex-wrap gap-[var(--space-sm)] items-center">
                  <input
                    className="field flex-1 min-w-[220px] !h-9"
                    placeholder="想重点看什么？（可选，如：事业方向 / 感情）"
                    value={overallFocus}
                    onChange={(e) => setOverallFocus(e.target.value)}
                  />
                  <span className="text-[var(--text-xs)] text-[var(--color-ink-3)]">先存档，再点上方「AI 全盘解读」</span>
                </div>
              )}
              {overallBusy && <p className="m-0 text-[var(--text-sm)] text-[var(--color-ink-2)]">解读中（约 1–2 分钟，白话输出）…</p>}
              {overallResult && (
                <div className="flex flex-col gap-[var(--space-sm)]">
                  <p className="m-0 text-[var(--text-base)] font-display font-semibold text-[var(--color-primary)]">{overallResult.summary?.core ?? "—"}</p>
                  {overallResult.summary && (
                    <p className="m-0 text-[var(--text-sm)]">{overallResult.summary.pattern} · {overallResult.summary.tendency}</p>
                  )}
                  <ul className="m-0 p-0 list-none flex flex-col gap-[var(--space-2xs)]">
                    {(overallResult.analysis ?? []).map((x, i) => (
                      <li key={i} className="text-[var(--text-sm)]"><b className="text-[var(--color-primary)]">{x.aspect}</b> — {x.text}</li>
                    ))}
                  </ul>
                  {(overallResult.advice ?? []).length > 0 && (
                    <ul className="m-0 pl-[var(--space-lg)] text-[var(--text-sm)] flex flex-col gap-[var(--space-2xs)]">
                      {(overallResult.advice ?? []).map((x, i) => <li key={i}>{x}</li>)}
                    </ul>
                  )}
                  <div className="flex items-center gap-[var(--space-sm)]">
                    {overallResult.disclaimer && (
                      <span className="text-[var(--text-xs)] text-[var(--color-ink-3)]">{overallResult.disclaimer}</span>
                    )}
                    <button className="btn btn-ghost !h-8 !text-[0.75rem] print:hidden" onClick={() => { setOverallResult(null); setOverallFocus(""); }}>
                      重新解读
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 夫妻宫深读结果 */}
            {palaceResult && (
              <div className="glass-panel p-[var(--space-lg)]" data-reveal>
                <div className="flex items-center gap-[var(--space-xs)] mb-[var(--space-sm)]">
                  <span className="ms-icon text-[var(--color-primary)]">favorite</span>
                  <h2 className="!text-[var(--text-base)] m-0">夫妻宫深读</h2>
                </div>
                <p className="m-0 text-[var(--text-base)] font-display font-semibold text-[var(--color-primary)]">{palaceResult.summary?.core ?? "—"}</p>
                {palaceResult.summary && (
                  <p className="m-0 mt-[var(--space-2xs)] text-[var(--text-sm)]">{palaceResult.summary.pattern} · {palaceResult.summary.tendency}</p>
                )}
                <ul className="m-0 mt-[var(--space-sm)] p-0 list-none flex flex-col gap-[var(--space-2xs)]">
                  {(palaceResult.analysis ?? []).map((x, i) => (
                    <li key={i} className="text-[var(--text-sm)]"><b className="text-[var(--color-primary)]">{x.aspect}</b> — {x.text}</li>
                  ))}
                </ul>
                {(palaceResult.advice ?? []).length > 0 && (
                  <ul className="m-0 mt-[var(--space-sm)] pl-[var(--space-lg)] text-[var(--text-sm)] flex flex-col gap-[var(--space-2xs)]">
                    {(palaceResult.advice ?? []).map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                )}
              </div>
            )}

            {/* 传统 4×4 命盘（移动端横向滚动，保持宫位方位阅读习惯） */}
            <div className="overflow-x-auto -mx-[var(--space-md)] px-[var(--space-md)] md:mx-0 md:px-0" data-reveal>
              <div ref={gridRef} className="grid grid-cols-4 gap-[var(--space-2xs)] min-w-[720px]">
                {GRID_ORDER.map((br, i) => {
                  const p = br ? palaces.find((x) => x.earthlyBranch === br) : null;
                  return p ? <PalaceCell key={i} p={p} /> : <div key={i} />;
                })}
                {/* 中宫：命盘基本数据 */}
                <div className="col-start-2 col-end-4 row-start-2 row-end-4 panel p-[var(--space-sm)] flex flex-col justify-between" style={{ background: "var(--color-surface-2)" }}>
                  <div className="flex flex-col gap-[var(--space-2xs)] text-[var(--text-sm)]">
                    <div className="flex justify-between border-b border-[var(--border-soft)] pb-[3px]">
                      <span className="text-[var(--color-ink-3)]">五行局</span>
                      <b className="font-display text-[var(--color-primary)]">{info.fiveElementsClass ?? "—"}</b>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--color-ink-3)]">命主</span>
                      <b className="font-display text-[var(--color-primary)]">{info.soul ?? "—"}</b>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--color-ink-3)]">身主</span>
                      <b className="font-display text-[var(--color-primary)]">{info.body ?? "—"}</b>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--color-ink-3)]">身宫</span>
                      <span className="font-display">{palaces.find((x) => x.isBodyPalace)?.name ?? "—"}</span>
                    </div>
                    {info.chineseDate && (
                      <div className="flex justify-between text-[0.6875rem] text-[var(--color-ink-3)]">
                        <span>干支</span>
                        <span className="data-mono">{info.chineseDate.replaceAll(" ", "")}</span>
                      </div>
                    )}
                  </div>
                  <div className="text-[0.5625rem] leading-[1.6] text-[var(--color-ink-3)] flex flex-wrap gap-x-[8px]">
                    <span>主星（墨绿）</span>
                    <span>辅星/杂耀（灰）</span>
                    <span>禄权科忌=四化</span>
                    <span>角标=大限</span>
                  </div>
                </div>
              </div>
            </div>
            <p className="m-0 text-[var(--text-xs)] text-[var(--color-ink-3)]">
              排盘引擎 iztro（开源紫微斗数库）· 时间口径复用八字盘的标准化真太阳时 · 民俗文化参考
            </p>
          </>
        )}
      </main>
    </div>
  );
}
