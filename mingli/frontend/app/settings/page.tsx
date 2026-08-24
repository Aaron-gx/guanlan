"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useLoadReveal } from "@/lib/gsap";
import UserAdmin from "@/components/UserAdmin";

interface AiConfig {
  base_url: string; model: string; has_key: boolean; api_key_hint: string;
}
interface Me {
  username: string; role: string;
}

export default function SettingsPage() {
  const revealRef = useLoadReveal<HTMLDivElement>();
  const [cfg, setCfg] = useState<AiConfig | null>(null);
  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    api.get<AiConfig>("/api/ai/config").then((c) => {
      setCfg(c);
      setBaseUrl(c.base_url);
      setModel(c.model);
    });
    api.get<Me>("/api/auth/me").then(setMe).catch(() => setMe(null));
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg("");
    setErr("");
    try {
      await api.post("/api/ai/config", {
        ai_base_url: baseUrl,
        ai_model: model,
        ai_api_key: apiKey,
      });
      setMsg("已保存。密钥只存本地 SQLite，浏览器不保存。");
      setApiKey("");
      const c = await api.get<AiConfig>("/api/ai/config");
      setCfg(c);
    } catch (e2) {
      setErr(String((e2 as Error).message ?? e2));
    } finally {
      setSaving(false);
    }
  }

  const labelCls = "label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]";

  return (
    <div ref={revealRef}>
      <main className="w-full max-w-[1180px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-xl)] md:py-[var(--space-3xl)] flex flex-col gap-[var(--space-lg)]">
        <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--color-ink)] m-0" data-reveal>系统设置</h1>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[var(--space-lg)]">
          {/* AI 配置 */}
          <form onSubmit={save} className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-md)]" data-reveal>
            <div className="flex items-center gap-[var(--space-xs)] pb-[var(--space-xs)] border-b border-[var(--color-border)]">
              <span className="ms-icon text-[var(--color-primary)]">psychology</span>
              <h2 className="!text-[var(--text-base)] m-0">AI 配置</h2>
              <span className={`badge ml-auto ${cfg?.has_key ? "badge-ai" : ""}`}>{cfg?.has_key ? "已配置" : "未配置"}</span>
            </div>

            <label className="block">
              <span className={labelCls}>API Base URL（OpenAI 兼容协议）</span>
              <input className="field" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://api.deepseek.com/v1" required />
            </label>

            <label className="block">
              <span className={labelCls}>模型名</span>
              <input className="field" value={model} onChange={(e) => setModel(e.target.value)}
                placeholder="如 deepseek-chat / gpt-4o / glm-4.6 …" required />
            </label>

            <label className="block">
              <span className={labelCls}>
                API Key {cfg?.has_key ? `（${cfg.api_key_hint}，留空则不修改）` : "（未配置）"}
              </span>
              <input className="field" type="password" value={apiKey}
                onChange={(e) => setApiKey(e.target.value)} placeholder="sk-…" />
            </label>

            {msg && <p role="status" className="m-0 text-[var(--text-sm)] text-[var(--wx-wood)]">{msg}</p>}
            {err && <p role="alert" className="m-0 text-[var(--text-sm)] text-[var(--color-danger)]">{err}</p>}

            <button className="btn w-fit" disabled={saving} data-state={saving ? "loading" : undefined}>
              {saving ? "保存中…" : "保存配置"}
            </button>

            <p className="m-0 pt-[var(--space-xs)] border-t border-[var(--color-border)] text-[0.8125rem] leading-relaxed text-[var(--color-ink-3)]">
              深读/合婚/解卦会把命盘文本（脱敏：不含姓名）发送到所配置的云端模型。
              调用审计只记哈希与耗时，不存原文。
            </p>
          </form>

          {/* 系统信息 */}
          <section className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-md)]" data-reveal>
            <div className="flex items-center gap-[var(--space-xs)] pb-[var(--space-xs)] border-b border-[var(--color-border)]">
              <span className="ms-icon text-[var(--color-primary)]">info</span>
              <h2 className="!text-[var(--text-base)] m-0">系统信息</h2>
            </div>
            <ul className="m-0 p-0 list-none text-[var(--text-sm)] flex flex-col gap-[var(--space-xs)]">
              {[
                ["应用", "观澜 · 命理研究工作台"],
                ["八字引擎", "跃渊引擎（lunar-python 确定性计算）"],
                ["紫微引擎", "iztro 引擎（前端计算，时间口径复用后端标准化）"],
                ["数据存储", "本地 SQLite 数据库（排盘/解读/预测全部可溯）"],
                ["时间口径", "后端唯一：真太阳时标准化 v1"],
              ].map(([k, v]) => (
                <li key={k} className="flex justify-between gap-[var(--space-md)] border-b border-[var(--color-border)] pb-[var(--space-2xs)]">
                  <span className="text-[var(--color-ink-3)] shrink-0">{k}</span>
                  <span className="text-right">{v}</span>
                </li>
              ))}
            </ul>
            <p className="m-0 mt-auto text-[0.8125rem] leading-relaxed text-[var(--color-ink-3)]">
              边界声明：规则报告仅供传统命理文化研究与自我观察参考，不构成医疗、法律、投资建议；不做宿命断语。
            </p>
          </section>

          {me?.role === "admin" && <UserAdmin meName={me.username} />}
        </div>
      </main>
    </div>
  );
}
