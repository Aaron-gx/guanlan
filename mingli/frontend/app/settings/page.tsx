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

export default function SettingsPage() {
  const revealRef = useLoadReveal<HTMLDivElement>();
  const [cfg, setCfg] = useState<AiConfig | null>(null);
  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<"ai" | "share" | "account" | "about">("ai");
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

  const labelCls = "label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]";

  return (
    <div ref={revealRef}>
      <main className="w-full max-w-[1180px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-xl)] md:py-[var(--space-3xl)] flex flex-col gap-[var(--space-lg)]">
        <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--color-ink)] m-0" data-reveal>系统设置</h1>

        {/* 分页签：一次只看一件事 */}
        <div className="flex gap-[2px] p-[3px] rounded-[8px] w-fit" style={{ background: "var(--brand-light)" }} role="tablist" data-reveal>
          {([
            ["ai", "AI 配置"],
            ["share", "亲属共享"],
            ...(me?.role === "admin" ? [["account", "账号管理"] as [string, string]] : []),
            ["about", "关于系统"],
          ] as [string, string][]).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k as typeof tab)}
              className="px-[16px] py-[7px] rounded-[6px] text-[0.875rem] border-none cursor-pointer"
              style={tab === k ? { background: "var(--brand)", color: "var(--on-brand)" } : { background: "transparent", color: "var(--brand)" }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-[var(--space-lg)]">
          {/* AI 配置 */}
          {tab === "ai" && (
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
              AI 功能会把你当前操作相关的命理数据发送到你所配置的服务商分析，
              详情见{" "}
              <Link href="/privacy" className="no-underline" style={{ color: "var(--color-primary)" }}>
                《隐私政策与使用边界》
              </Link>
              。
            </p>
          </form>
          )}

          {/* 系统信息 */}
          {tab === "about" && (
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
                ["数据存储", "本机存储（排盘/解读/预测全程可溯）"],
                ["时间口径", "后端唯一：真太阳时标准化 v1"],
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

          {me?.role === "admin" && tab === "account" && <UserAdmin meName={me.username} />}

          {/* 亲属共享：按"人"集中管理（全部档案 / 自选档案） */}
          {tab === "share" && (
          <section className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-md)]" data-reveal>
            <div className="flex items-center gap-[var(--space-xs)] pb-[var(--space-xs)] border-b border-[var(--color-border)]">
              <span className="ms-icon text-[var(--color-primary)]">family_group</span>
              <h2 className="!text-[var(--text-base)] m-0">亲属共享</h2>
            </div>
            <ShareSettings />
          </section>
          )}
        </div>
      </main>
    </div>
  );
}
