"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useLoadReveal } from "@/lib/gsap";
import UserAdmin from "@/components/UserAdmin";
import ShareSettings from "@/components/ShareSettings";

interface AiConfig {
  base_url: string; model: string; has_key: boolean; api_key_hint: string;
}
interface Me {
  username: string; role: string;
}

type Tab = "ai" | "share" | "account" | "about";

const TABS: { key: Tab; label: string; icon: string; adminOnly?: boolean }[] = [
  { key: "ai", label: "AI 配置", icon: "psychology" },
  { key: "share", label: "亲属共享", icon: "family_group" },
  { key: "account", label: "账号管理", icon: "manage_accounts", adminOnly: true },
  { key: "about", label: "关于系统", icon: "info" },
];

export default function SettingsPage() {
  const revealRef = useLoadReveal<HTMLDivElement>();
  const [cfg, setCfg] = useState<AiConfig | null>(null);
  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<Tab>("ai");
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
      setMsg("已保存。");
      setApiKey("");
      const c = await api.get<AiConfig>("/api/ai/config");
      setCfg(c);
    } catch (e2) {
      setErr(String((e2 as Error).message ?? e2));
    } finally {
      setSaving(false);
    }
  }

  const visibleTabs = TABS.filter((t) => !t.adminOnly || me?.role === "admin");
  const labelCls = "label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]";

  return (
    <div ref={revealRef}>
      <main className="w-full max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-xl)] md:py-[var(--space-3xl)] flex flex-col gap-[var(--space-lg)]">
        {/* 头行：标题 + 当前身份 */}
        <div className="flex flex-wrap items-end justify-between gap-[var(--space-sm)]" data-reveal>
          <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--color-ink)] m-0">系统设置</h1>
          {me && (
            <span className="text-[var(--text-sm)] text-[var(--color-ink-3)]">
              当前登录：<b className="text-[var(--color-ink)]">{me.username}</b>
              {me.role === "admin" ? " · 管理员" : " · 用户"}
            </span>
          )}
        </div>

        {/* 主体：左侧导航 + 右侧内容（移动端导航变横滚胶囊） */}
        <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-[var(--space-lg)] items-start" data-reveal>
          <nav
            className="panel p-[6px] flex flex-row md:flex-col gap-[2px] overflow-x-auto md:overflow-visible no-scrollbar md:sticky md:top-[84px]"
            role="tablist"
            aria-label="设置分区"
          >
            {visibleTabs.map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className="flex items-center gap-[10px] px-[14px] py-[10px] rounded-[8px] text-[0.875rem] border-none cursor-pointer whitespace-nowrap shrink-0 md:w-full text-left transition-colors"
                style={
                  tab === t.key
                    ? { background: "var(--brand)", color: "var(--on-brand)" }
                    : { background: "transparent", color: "var(--color-ink-2)" }
                }
              >
                <span className="ms-icon" style={{ fontSize: 18 }} aria-hidden>{t.icon}</span>
                {t.label}
              </button>
            ))}
          </nav>

          <div className="grid grid-cols-1 gap-[var(--space-lg)] min-w-0">
            {/* AI 配置 */}
            {tab === "ai" && (
              <form onSubmit={save} className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-md)]" data-reveal>
                <div className="flex items-center gap-[var(--space-xs)] pb-[var(--space-xs)] border-b border-[var(--color-border)]">
                  <span className="ms-icon text-[var(--color-primary)]">psychology</span>
                  <h2 className="!text-[var(--text-base)] m-0">AI 配置（OpenAI 兼容协议）</h2>
                  <span className={`badge ml-auto ${cfg?.has_key ? "badge-ai" : ""}`}>
                    {cfg?.has_key ? `已配置 · ${cfg.model || "未填模型"}` : "未配置"}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-[var(--space-md)]">
                  <label className="block">
                    <span className={labelCls}>API Base URL</span>
                    <input className="field" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="https://api.deepseek.com/v1" required />
                  </label>
                  <label className="block">
                    <span className={labelCls}>模型名</span>
                    <input className="field" value={model} onChange={(e) => setModel(e.target.value)}
                      placeholder="如 deepseek-chat / gpt-4o / glm-4.6 …" required />
                  </label>
                </div>

                <label className="block">
                  <span className={labelCls}>
                    API Key {cfg?.has_key ? `（${cfg.api_key_hint}，留空则不修改）` : "（未配置）"}
                  </span>
                  <input className="field" type="password" value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)} placeholder="sk-…" />
                </label>

                <div className="flex items-center gap-[var(--space-md)] flex-wrap">
                  <button className="btn w-fit" disabled={saving} data-state={saving ? "loading" : undefined}>
                    {saving ? "保存中…" : "保存配置"}
                  </button>
                  {msg && <span role="status" className="m-0 text-[var(--text-sm)] text-[var(--wx-wood)]">{msg}</span>}
                  {err && <span role="alert" className="m-0 text-[var(--text-sm)] text-[var(--color-danger)]">{err}</span>}
                </div>

                <p className="m-0 pt-[var(--space-xs)] border-t border-[var(--color-border)] text-[0.8125rem] leading-relaxed text-[var(--color-ink-3)]">
                  AI 功能会把你当前操作相关的命理数据发送到你所配置的服务商分析，
                  详情见{" "}
                  <Link href="/privacy" className="no-underline" style={{ color: "var(--color-primary)" }}>
                    《隐私政策与使用边界》
                  </Link>
                  。配置保存在本机，不经过任何第三方中转。
                </p>
              </form>
            )}

            {/* 亲属共享 */}
            {tab === "share" && (
              <section className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-md)]" data-reveal>
                <div className="flex items-center gap-[var(--space-xs)] pb-[var(--space-xs)] border-b border-[var(--color-border)]">
                  <span className="ms-icon text-[var(--color-primary)]">family_group</span>
                  <h2 className="!text-[var(--text-base)] m-0">亲属共享</h2>
                </div>
                <p className="m-0 text-[var(--text-sm)] text-[var(--color-ink-3)]">
                  按「人」集中管理：可把某位家人的档案全部共享给其他用户，或只共享自选的几张盘。
                </p>
                <ShareSettings />
              </section>
            )}

            {tab === "account" && me?.role === "admin" && <UserAdmin meName={me.username} />}

            {/* 系统信息 */}
            {tab === "about" && (
              <section className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-md)]" data-reveal>
                <div className="flex items-center gap-[var(--space-xs)] pb-[var(--space-xs)] border-b border-[var(--color-border)]">
                  <span className="ms-icon text-[var(--color-primary)]">info</span>
                  <h2 className="!text-[var(--text-base)] m-0">关于系统</h2>
                </div>
                <ul className="m-0 p-0 list-none text-[var(--text-sm)] flex flex-col gap-[var(--space-xs)]">
                  {[
                    ["应用", "观澜 · 命理研究工作台"],
                    ["八字引擎", "跃渊引擎（lunar-python 确定性计算）"],
                    ["紫微引擎", "iztro 引擎（前端计算，时间口径复用后端标准化）"],
                    ["数据存储", "本机存储（排盘/解读/预测全程可溯）"],
                    ["时间口径", "后端唯一：真太阳时标准化 v1"],
                    ["使用手册", "各页数据释义与运作方式 → 手册页"],
                  ].map(([k, v]) => (
                    <li key={k} className="flex justify-between gap-[var(--space-md)] border-b border-[var(--color-border)] pb-[var(--space-2xs)]">
                      <span className="text-[var(--color-ink-3)] shrink-0">{k}</span>
                      <span className="text-right">{v}</span>
                    </li>
                  ))}
                </ul>
                <p className="m-0 mt-auto text-[0.8125rem] leading-relaxed text-[var(--color-ink-3)]">
                  <Link href="/privacy" className="no-underline" style={{ color: "var(--color-primary)" }}>
                    隐私政策与使用边界 →
                  </Link>
                </p>
              </section>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
