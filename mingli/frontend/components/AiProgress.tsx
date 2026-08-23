"use client";

import { useEffect, useState } from "react";

/**
 * AI 深读进度条：占位期间给出时间预期。
 * 后端 AI 调用为同步长请求（实测 90–250s），无法拿到真实百分比，
 * 用「已耗时 + 阶段文案 + 渐进填充（渐近 90% 封顶）」表达进度，
 * 完成时由父组件卸载本组件。
 */
export default function AiProgress({ label = "AI 深读", startedAt = 0 }: { label?: string; startedAt?: number }) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const elapsed = Math.max(0, (now - (startedAt || now)) / 1000);
  // 渐近 90%：前 20s 走到 ~45%，2 分钟到 ~75%，5 分钟到 ~88%
  const pct = Math.min(90, 90 * (1 - Math.exp(-elapsed / 90)));
  const stage =
    elapsed < 4 ? `${label}准备中…`
    : elapsed < 20 ? "规则层计算完成，正在组织语言…"
    : elapsed < 60 ? `${label}进行中，通常 1–4 分钟…`
    : `${label}仍在生成，长问题可能更久，可稍候…`;

  return (
    <div className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-xs)]" role="status" aria-live="polite">
      <div className="flex items-baseline justify-between">
        <span className="text-[var(--text-sm)] text-[var(--color-ink-2)]">{stage}</span>
        <span className="data-mono text-[var(--text-xs)] text-[var(--color-ink-3)]" style={{ fontVariantNumeric: "tabular-nums" }}>
          {Math.floor(elapsed / 60)}:{String(Math.floor(elapsed % 60)).padStart(2, "0")}
        </span>
      </div>
      <div className="h-[6px] rounded-full overflow-hidden" style={{ background: "var(--border-soft)" }}>
        <div
          className="h-full rounded-full"
          style={{ width: `${Math.max(6, pct)}%`, background: "var(--brand)" }}
        />
      </div>
      <span className="text-[var(--text-xs)] text-[var(--color-ink-3)]">此栏可在结果返回后自动收起，无需刷新页面</span>
    </div>
  );
}
