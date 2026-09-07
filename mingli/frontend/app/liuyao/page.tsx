"use client";

import { FormEvent, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import AiProgress from "@/components/AiProgress";
import RecordVerify from "@/components/RecordVerify";
import { wxEl } from "@/components/wuxing";

interface YaoLine {
  位: string; 干支: string; 五行: string; 阳: boolean;
  六亲: string; 六兽: string; 世应: string; 动: boolean;
  旬空: boolean; 月破: boolean; 暗动: boolean;
  伏神: { 干支: string; 五行: string; 六亲: string } | null;
}

interface BianLine {
  位: string; 干支: string; 五行: string; 阳: boolean; 六亲: string; 变出: boolean;
}

interface ZhuangGua {
  体系: string; 日干支: string; 月建: string; 旬空: string; 月破: string; 六兽起: string;
  本卦: {
    卦名: string; 卦宫: string; 卦类型: string; 世: string; 应: string;
    六冲卦: boolean; 六合卦: boolean; 六爻: YaoLine[];
  };
  变卦: { 卦名: string; 卦宫: string; 六爻: BianLine[] } | null;
  用神: { 用神: string; 口径: string; 方式: string; 上卦?: boolean; 爻位?: string; 伏神?: string };
}

interface Gua {
  method: string; source: string; question: string;
  本卦: string; 变卦: string; 动爻: string[];
  cast_at: string; note: string; note_interpretation?: string;
  装卦?: ZhuangGua;
  interpretation?: {
    summary: { question_focus: string; core: string; tendency: string };
    analysis: { aspect: string; text: string }[];
    advice: string[];
    disclaimer: string;
  } | null;
}

function yaoSymbol(阳: boolean, 动: boolean) {
  const base = 阳 ? "▅▅▅▅▅" : "▅▅ ▅▅";
  if (!动) return base;
  return `${base} ${阳 ? "○" : "×"}`; // 老阳动记○，老阴动记×
}

const YAO_LABEL: Record<number, string> = {
  6: "老阴（动爻 ×）",
  7: "少阳",
  8: "少阴",
  9: "老阳（动爻 ○）",
};

/** 单枚铜钱：真 3D 翻转（字面 2 / 背面 3）。flipping=抛掷旋转中；settling=刚落定的光晕。 */
function Coin({ value, flipping, settling, duration }: { value: number; flipping: boolean; settling?: boolean; duration?: number }) {
  const isBack = value === 3;
  return (
    <div className={`coin-3d${flipping ? " is-flipping" : ""}${settling ? " is-settling" : ""}`} aria-hidden>
      <div
        className="coin-inner"
        style={
          flipping
            ? { animationDuration: `${duration ?? 0.9}s` }
            : { transform: `rotateY(${isBack ? 180 : 0}deg)` }
        }
      >
        <div className="coin-face coin-front">
          <span style={{ fontFamily: "var(--font-display)", fontSize: 20, lineHeight: 1 }}>字</span>
          <span className="data-mono" style={{ fontSize: 11, opacity: 0.75 }}>=2</span>
        </div>
        <div className="coin-face coin-back">
          <span style={{ fontFamily: "var(--font-display)", fontSize: 20, lineHeight: 1 }}>背</span>
          <span className="data-mono" style={{ fontSize: 11, opacity: 0.75 }}>=3</span>
        </div>
      </div>
      <div className="coin-halo" />
    </div>
  );
}

export default function LiuyaoPage() {
  const [method, setMethod] = useState<"coins" | "time" | "numbers">("coins");
  const [question, setQuestion] = useState("");
  const [numA, setNumA] = useState("");
  const [numB, setNumB] = useState("");
  const [gua, setGua] = useState<Gua | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [reinterpretBusy, setReinterpretBusy] = useState(false);

  // 现摇硬币：六次投掷（每次三枚：背=3 / 字=2），三枚逐枚落定后记录，全部完成后再装卦
  const [throws, setThrows] = useState<{ coins: number[]; sum: number }[]>([]);
  const [flipping, setFlipping] = useState(false);
  const [liveCoins, setLiveCoins] = useState<number[] | null>(null); // 本次翻转中→揭晓的三枚
  const [settled, setSettled] = useState(0); // 已落定枚数（0~3，逐枚 +1 制造节奏）

  function randomCoin(): number {
    // 背=3 / 字=2 各半（非加密场景，等概率即可）
    return Math.random() < 0.5 ? 3 : 2;
  }

  function throwOnce() {
    if (flipping || throws.length >= 6) return;
    setFlipping(true);
    setLiveCoins(null);
    setSettled(0);
    const coins = [randomCoin(), randomCoin(), randomCoin()];
    window.setTimeout(() => {
      setLiveCoins(coins);
      setFlipping(false);
      // 三枚逐枚落定（间隔 150ms），全部落定后记入记录
      window.setTimeout(() => setSettled(1), 150);
      window.setTimeout(() => setSettled(2), 300);
      window.setTimeout(() => {
        setSettled(3);
        setThrows((t) => [...t, { coins, sum: coins[0] + coins[1] + coins[2] }]);
      }, 450);
    }, 900);
  }

  async function cast(e: FormEvent) {
    e.preventDefault();
    setErr("");
    if (method === "coins") {
      // 进入现摇流程：清空旧卦与记录，立即摇第一次
      setGua(null);
      setThrows([]);
      setLiveCoins(null);
      window.setTimeout(throwOnce, 60);
      return;
    }
    await submitQigua();
  }

  async function submitQigua(values?: number[]) {
    setBusy(true);
    setStartedAt(Date.now());
    try {
      const body: Record<string, unknown> = { method: values ? "values" : method, question };
      if (method === "numbers") body.numbers = [Number(numA), Number(numB)];
      if (values) body.values = values;
      setGua(await api.post<Gua>("/api/liuyao/qigua", body));
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : String(e2));
    } finally {
      setBusy(false);
    }
  }

  // 重新解卦：卦象不变，只重试 AI 解读（失败重试入口）
  async function reinterpret() {
    if (!gua?.装卦) return;
    setReinterpretBusy(true);
    setErr("");
    try {
      const r = await api.post<{ interpretation: Gua["interpretation"] }>("/api/liuyao/reinterpret", {
        question: gua.question,
        source: gua.source,
        cast_at: gua.cast_at,
        zhuanggua: gua.装卦,
      });
      setGua({ ...gua, interpretation: r.interpretation, note_interpretation: "" });
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : String(e2));
    } finally {
      setReinterpretBusy(false);
    }
  }

  // 六次摇完 → 自动装卦
  useEffect(() => {
    if (throws.length === 6 && !flipping && !gua && !busy) {
      submitQigua(throws.map((t) => t.sum));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [throws, flipping]);

  const zg = gua?.装卦;
  const ys = zg?.用神;

  return (
    <main className="w-full max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-xl)] md:py-[var(--space-3xl)] flex flex-col gap-[var(--space-lg)]">
      <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--color-primary)] m-0">六爻</h1>

      {/* 起卦表单：横向一行 */}
      <form onSubmit={cast} className="panel p-[var(--space-lg)] flex flex-wrap items-end gap-[var(--space-md)]">
        <label className="block flex-1 min-w-[240px]">
          <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]">所问之事（越具体越准）</span>
          <input className="field" value={question} onChange={(e) => setQuestion(e.target.value)}
            placeholder="如：这次合作能不能成？" required />
        </label>
        <div>
          <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]">起卦方式</span>
          <div className="segmented w-fit">
            {([["coins", "摇硬币"], ["time", "时间起卦"], ["numbers", "报两数"]] as const).map(([m, label]) => (
              <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}>{label}</button>
            ))}
          </div>
        </div>
        {method === "numbers" && (
          <div className="flex gap-[var(--space-sm)]">
            <label className="block w-[110px]">
              <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">第一数（上卦）</span>
              <input type="number" className="field" value={numA} onChange={(e) => setNumA(e.target.value)} required min={1} />
            </label>
            <label className="block w-[110px]">
              <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">第二数（下卦）</span>
              <input type="number" className="field" value={numB} onChange={(e) => setNumB(e.target.value)} required min={1} />
            </label>
          </div>
        )}
        <button className="btn" disabled={busy} data-state={busy ? "loading" : undefined}>
          {busy ? "起卦中…" : method === "coins" && throws.length === 0 ? "开始摇卦" : method === "coins" ? "重新摇" : "起卦"}
        </button>
      </form>

      {/* 现摇硬币面板：三枚硬币翻转动效 + 逐次数值 + 爻象累积 */}
      {method === "coins" && (throws.length > 0 || liveCoins !== null || flipping) && (
        <section className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-md)]" aria-live="polite">
          <div className="flex items-center justify-between flex-wrap gap-[var(--space-xs)]">
            <h3 className="!text-[var(--text-base)] m-0 font-display">
              现摇硬币 · 第 {Math.min(throws.length + (flipping ? 1 : 0), 6)} / 6 次
            </h3>
            <span className="text-[var(--text-xs)] text-[var(--color-ink-3)]">背 = 3，字 = 2；三枚合计定一爻（6/8 阴，7/9 阳，6/9 为动爻）</span>
          </div>

          {/* 三枚铜钱：抛掷旋转 → 逐枚落定 */}
          <div className="flex items-center justify-center gap-[18px] py-[6px]">
            {(liveCoins ?? [2, 2, 2]).map((c, i) => (
              <Coin
                key={i}
                value={c}
                flipping={flipping}
                settling={!flipping && liveCoins != null && settled >= i + 1}
                duration={0.8 + i * 0.12}
              />
            ))}
            {!flipping && liveCoins && settled === 3 && (
              <div className="ml-[14px] text-left">
                <div className="data-mono text-[1.375rem] font-bold text-[var(--color-primary)]">
                  {liveCoins.join(" + ")} = {liveCoins[0] + liveCoins[1] + liveCoins[2]}
                </div>
                <div className="text-[0.75rem] text-[var(--color-ink-3)]">
                  {YAO_LABEL[liveCoins[0] + liveCoins[1] + liveCoins[2]] ?? ""}
                </div>
              </div>
            )}
          </div>

          {/* 六次记录（自下而上成卦） + 摇掷按钮 */}
          <div className="flex items-center justify-between gap-[var(--space-md)] flex-wrap">
            <div className="flex flex-col-reverse gap-[2px]" aria-label="六次摇掷记录">
              {throws.map((t, i) => (
                <div key={i} className="flex items-center gap-[10px] text-[0.8125rem]">
                  <span className="text-[var(--color-ink-3)] w-[44px] shrink-0">第{i + 1}次</span>
                  <span className="data-mono">{t.coins.join("+")} = {t.sum}</span>
                  <span className="font-mono tracking-[2px]">{yaoSymbol(t.sum === 7 || t.sum === 9, t.sum === 6 || t.sum === 9)}</span>
                  {i === throws.length - 1 && !busy && <span className="tag">{YAO_LABEL[t.sum]}</span>}
                </div>
              ))}
            </div>
            {throws.length > 0 && throws.length < 6 && !flipping && (
              <button type="button" className="btn" onClick={throwOnce}>
                摇第 {throws.length + 1} 次
              </button>
            )}
            {flipping && <span className="text-[0.8125rem] text-[var(--color-ink-2)]">硬币翻转中…</span>}
          </div>
        </section>
      )}

      {err && <div className="alert" role="alert">{err}</div>}

      {busy && <AiProgress label="装卦与解卦" startedAt={startedAt} />}

      {gua && zg && (
        <>
          {/* 卦名 hero 卡：色带 + 大字卦名 */}
          <section
            className="panel p-0 overflow-hidden"
            style={{ borderLeft: "3px solid var(--brand)" }}
          >
            <div className="p-[var(--space-lg)] flex flex-wrap items-center justify-between gap-[var(--space-sm)]"
              style={{ background: "var(--brand-light)" }}>
              <div className="flex flex-wrap items-baseline gap-x-[var(--space-md)] gap-y-[var(--space-2xs)]">
                <h2 className="!text-[var(--text-2xl)] m-0 font-display text-[var(--color-primary)]">{zg.本卦.卦名}</h2>
                {zg.变卦 && (
                  <span className="text-[var(--text-lg)] text-[var(--color-ink-2)] font-display">→ {zg.变卦.卦名}</span>
                )}
                <span className="text-[var(--text-sm)] text-[var(--color-ink-2)]">
                  {zg.本卦.卦宫} · {zg.本卦.卦类型} · 世{zg.本卦.世} 应{zg.本卦.应}
                </span>
              </div>
              <RecordVerify
                source="liuyao"
                question={question || "未填写所问之事"}
                summary={`${zg.本卦.卦名}${zg.变卦 ? `→${zg.变卦.卦名}` : ""}｜${zg.本卦.卦宫}·世${zg.本卦.世}应${zg.本卦.应}｜用神${zg.用神.用神}｜${gua.interpretation?.summary?.core ?? gua.note_interpretation ?? ""}`.slice(0, 300)}
              />
              <div className="flex flex-wrap gap-[var(--space-2xs)]">
                {(zg.本卦.六冲卦 || zg.本卦.六合卦) && (
                  <span className="badge">{zg.本卦.六冲卦 ? "六冲卦" : "六合卦"}</span>
                )}
                {gua.动爻.length > 0 && <span className="badge">动爻：{gua.动爻.join("、")}</span>}
              </div>
            </div>
            <p className="m-0 px-[var(--space-lg)] py-[var(--space-2xs)] text-[var(--text-xs)] text-[var(--color-ink-2)]">
              {gua.source} · {gua.cast_at.replace("T", " ")}
            </p>
          </section>

          {/* 装卦表：本卦 + 变卦 */}
          <div className={`grid gap-[var(--space-lg)] ${zg.变卦 ? "xl:grid-cols-[1.2fr_1fr]" : "max-w-[760px]"}`}>
            <div className="panel p-[var(--space-lg)]">
              <h3 className="!text-[var(--text-base)] m-0 mb-[var(--space-sm)]">本卦 · {zg.本卦.卦名}</h3>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse min-w-[440px] text-[var(--text-sm)]">
                  <thead>
                    <tr className="text-[0.75rem] text-[var(--color-ink-2)]">
                      <th className="font-medium text-left pb-[8px]">爻位</th>
                      <th className="font-medium text-left pb-[8px]">六兽</th>
                      <th className="font-medium text-left pb-[8px]">六亲</th>
                      <th className="font-medium text-center pb-[8px]">世应</th>
                      <th className="font-medium text-left pb-[8px]">爻象</th>
                      <th className="font-medium text-left pb-[8px]">纳甲</th>
                      <th className="font-medium text-left pb-[8px]">标记</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...zg.本卦.六爻].reverse().map((ln) => (
                      <tr
                        key={ln.位}
                        className="border-t border-[var(--border-soft)]"
                        style={ln.动 ? { color: "var(--color-primary)" } : ln.世应 === "世" ? { background: "var(--brand-light)" } : undefined}
                      >
                        <td className="py-[7px] text-[0.75rem] text-[var(--color-ink-3)] whitespace-nowrap">{ln.位}爻</td>
                        <td className="py-[7px] whitespace-nowrap">{ln.六兽}</td>
                        <td className="py-[7px]">{ln.六亲}</td>
                        <td className="py-[7px] text-center font-semibold">
                          {ln.世应 && <span style={{ color: ln.世应 === "世" ? "var(--color-primary)" : undefined }}>{ln.世应}</span>}
                        </td>
                        <td className="py-[7px] font-mono whitespace-nowrap">{yaoSymbol(ln.阳, ln.动)}</td>
                        <td className="py-[7px] whitespace-nowrap">
                          <span className={`el-${wxEl(ln.五行)}-t font-semibold`}>{ln.干支}</span>
                          <span className="text-[0.75rem] text-[var(--color-ink-2)] ml-[2px]">{ln.五行}</span>
                        </td>
                        <td className="py-[7px]">
                          <span className="flex flex-wrap gap-[3px]">
                            {ln.动 && <span className="shensha-tag">动</span>}
                            {ln.暗动 && <span className="shensha-tag">暗动</span>}
                            {ln.旬空 && <span className="shensha-tag">旬空</span>}
                            {ln.月破 && <span className="shensha-tag">月破</span>}
                            {ln.伏神 && (
                              <span className="shensha-tag">
                                伏{ln.伏神.六亲}
                                <span className={`el-${wxEl(ln.伏神.五行)}-t ml-[2px]`}>{ln.伏神.干支}</span>
                              </span>
                            )}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {zg.变卦 && (
              <div className="panel p-[var(--space-lg)]">
                <h3 className="!text-[var(--text-base)] m-0 mb-[var(--space-sm)]">变卦 · {zg.变卦.卦名}</h3>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse min-w-[280px] text-[var(--text-sm)]">
                    <thead>
                      <tr className="text-[0.75rem] text-[var(--color-ink-2)]">
                        <th className="font-medium text-left pb-[8px]">爻位</th>
                        <th className="font-medium text-left pb-[8px]">六亲</th>
                        <th className="font-medium text-left pb-[8px]">爻象</th>
                        <th className="font-medium text-left pb-[8px]">纳甲</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...zg.变卦.六爻].reverse().map((ln) => (
                        <tr key={ln.位} className="border-t border-[var(--border-soft)]"
                          style={ln.变出 ? { color: "var(--color-primary)" } : undefined}>
                          <td className="py-[7px] text-[0.75rem] text-[var(--color-ink-3)] whitespace-nowrap">{ln.位}爻</td>
                          <td className="py-[7px]">{ln.六亲}</td>
                          <td className="py-[7px] font-mono whitespace-nowrap">
                            {yaoSymbol(ln.阳, false)}{ln.变出 && " ▸"}
                          </td>
                          <td className="py-[7px] whitespace-nowrap">
                            <span className={`el-${wxEl(ln.五行)}-t font-semibold`}>{ln.干支}</span>
                            <span className="text-[0.75rem] text-[var(--color-ink-2)] ml-[2px]">{ln.五行}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="m-0 mt-[var(--space-sm)] text-[var(--text-xs)] text-[var(--color-ink-2)]">
                  变卦六亲仍以本卦宫{zg.本卦.卦宫}定；▸ 为动爻变出之爻。
                </p>
              </div>
            )}
          </div>

          {/* 盘面信息条 + 用神 */}
          <div className="panel p-[var(--space-lg)]">
            <div className="flex flex-wrap gap-x-[var(--space-xl)] gap-y-[var(--space-xs)] text-[var(--text-sm)]">
              {([["日干支", zg.日干支], ["月建", zg.月建], ["旬空", zg.旬空],
                ["月破", zg.月破], ["六兽起", zg.六兽起]] as const).map(([k, v]) => (
                <span key={k}>
                  <span className="text-[var(--color-ink-2)]">{k}</span>
                  <b className="ml-[var(--space-2xs)] font-display">{v}</b>
                </span>
              ))}
            </div>
            {ys && (
              <div className="mt-[var(--space-sm)] pt-[var(--space-sm)] border-t border-[var(--border-soft)]">
                <p className="m-0 text-[var(--text-sm)]">
                  <b className="text-[var(--color-primary)]">用神粗筛：{ys.用神}</b>
                  {ys.上卦 === true && ys.爻位 && <span className="ml-[var(--space-xs)]">上卦 · {ys.爻位}</span>}
                  {ys.上卦 === false && ys.伏神 && <span className="ml-[var(--space-xs)]">不上卦 · {ys.伏神}</span>}
                </p>
                <p className="m-0 mt-[var(--space-2xs)] text-[var(--text-xs)] text-[var(--color-ink-2)]">
                  {ys.口径}（{ys.方式}，深度断卦需 AI 深读）
                </p>
              </div>
            )}
          </div>

          {/* AI 解卦 */}
          {gua.interpretation ? (
            <div className="panel p-[var(--space-lg)]">
              <h3 className="!text-[var(--text-lg)] mb-[var(--space-xs)]">解卦 · {gua.interpretation.summary.question_focus}</h3>
              <p className="m-0 text-[var(--text-base)] font-semibold text-[var(--color-primary)]">{gua.interpretation.summary.core}</p>
              <p className="m-0 mt-[var(--space-xs)] text-[var(--text-sm)]">倾向：{gua.interpretation.summary.tendency}</p>
              <ul className="m-0 mt-[var(--space-md)] p-0 list-none space-y-[var(--space-sm)]">
                {gua.interpretation.analysis.map((a, i) => (
                  <li key={i}>
                    <b className="text-[var(--color-primary)]">{a.aspect}</b>
                    <p className="m-0 text-[var(--text-sm)]">{a.text}</p>
                  </li>
                ))}
              </ul>
              {gua.interpretation.advice?.length > 0 && (
                <ul className="m-0 mt-[var(--space-md)] pl-[var(--space-lg)] text-[var(--text-sm)]">
                  {gua.interpretation.advice.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              )}
              <p className="mt-[var(--space-md)] mb-0 text-[var(--text-xs)] text-[var(--color-ink-2)]">
                {gua.interpretation.disclaimer} · {gua.note}
              </p>
            </div>
          ) : (
            <div className="alert">
              {gua.note_interpretation}
              <p className="m-0 mt-[var(--space-xs)] text-[var(--text-sm)]">{gua.note}</p>
              <button
                type="button"
                className="btn btn-ghost !h-8 !text-[0.8125rem] mt-[var(--space-xs)] print:hidden"
                disabled={reinterpretBusy}
                onClick={reinterpret}
              >
                {reinterpretBusy ? "重新解卦中…" : "重新解卦（卦象不变）"}
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
