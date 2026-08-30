"use client";

import { useState } from "react";
import Link from "next/link";
import type { RuleReading } from "@/lib/api";
import { ganWx, wxEl } from "./wuxing";

export interface ChartMeta {
  monthZhi: string;
  engineName: string;
  engineVersion: string;
  policyVersion: string;
}

const WUXING = ["金", "木", "水", "火", "土"] as const;

/** 轻规则报告（demo 报告页）：verdict 卡 → 调候用神速览（小白层）→ 领域标注 → 五行意象 → 专业层折叠 → 证据条 + 免责。 */
export default function RuleReport({ reading, meta }: { reading: RuleReading; meta: ChartMeta }) {
  const [proOpen, setProOpen] = useState(false);
  const ws = reading.wangshuai;
  const yong = reading.tiaohou.yongshen;
  const yongWx = new Set(yong.map((g) => ganWx(g)));
  const needs = reading.needs_ai;
  const bingyao = needs.filter((s) => /病|药|六维|用神/.test(s));
  const yingqi = needs.filter((s) => /应期|流年/.test(s));
  const confidence = reading.tiaohou.confidence || "高";

  return (
    <div>
      {/* ── verdict 卡：全页唯一深色反色卡 ─────────── */}
      <div className="verdict-card mb-[24px]">
        <div>
          <div className="kicker-line">核心总评 · 规则层</div>
          <h2>
            {reading.ri_gan}{reading.ri_wuxing}日主生于{meta.monthZhi}月（月令{ws.月令地势}），旺衰粗筛判「{ws.tendency}」，调候用神取「{yong.join("、")}」为先。
          </h2>
          <div className="sub">此为规则引擎结论，格局成败、病药与应期判断需 AI 深读，见下方专业层标注。</div>
        </div>
        <div className="text-center rounded-[10px] px-[22px] py-[14px]" style={{ background: "rgba(255,255,255,.08)", border: "1px solid rgba(255,255,255,.2)" }}>
          <div className="text-[1.125rem]" style={{ fontFamily: "var(--font-display)" }}>规则确定性</div>
          <div className="text-[0.6875rem] mt-[4px] tracking-[1px]" style={{ color: "#c7d6d1" }}>{confidence} · S1 证据</div>
        </div>
      </div>

      {/* ── 调候用神速览（小白层） ──────────────────── */}
      <div className="mb-[26px]">
        <div className="section-title">
          <h3>调候用神速览 · 小白层</h3>
          <div className="line" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-[10px]">
          {WUXING.map((w) => {
            const yes = yongWx.has(w);
            return (
              <div key={w} className="panel p-[14px] text-center" style={{ borderRadius: 10 }}>
                <div className={`text-[1rem] mb-[4px] ${yes ? "text-[var(--brand)]" : "text-[var(--ink-light)]"}`}>{yes ? "●" : "○"}</div>
                <div className={`el-${wxEl(w)}-t text-[0.9375rem] font-semibold mb-[3px]`} style={{ fontFamily: "var(--font-display)" }}>{w}</div>
                <div className="text-[0.71875rem] text-[var(--ink-light)]">{yes ? "调候用神" : "喜忌未定"}</div>
              </div>
            );
          })}
        </div>
        <p className="m-0 mt-[10px] text-[0.75rem] text-[var(--ink-light)]">
          完整喜用 / 忌神判定涉及格局与病药交叉推理，规则层不下断语，属「需 AI 深读」范围。符号遵循跃渊系统：● 用神 / ○ 未定，非正邪对立标注。
        </p>
      </div>

      {/* ── 生活参考 · 领域标注 ────────────────────── */}
      <div className="mb-[26px]">
        <div className="section-title">
          <h3>生活参考 · 领域标注</h3>
          <div className="line" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-[12px]">
          <div className="panel p-[16px]" style={{ borderRadius: 10 }}>
            <div className="text-[0.875rem] font-semibold mb-[6px]" style={{ fontFamily: "var(--font-display)" }}>五行 · 颜色方位</div>
            <div className="text-[0.78125rem] text-[var(--ink-light)] leading-[1.6]">
              调候五行宜参考：
              {[...yongWx].map((w) => {
                const d = reading.wuxing_life.detail[w];
                return d ? `${w}（${d.方位} · ${d.颜色}）` : w;
              }).join("、")}
              。全五行意象见下表，供生活参照，非绝对判定。
            </div>
          </div>
          <div className="panel p-[16px]" style={{ borderRadius: 10 }}>
            <div className="text-[0.875rem] font-semibold mb-[6px]" style={{ fontFamily: "var(--font-display)" }}>格局成败</div>
            <div className="text-[0.78125rem] text-[var(--ink-light)] leading-[1.6]">
              月令定格暂取「{reading.geju.格局}」，是否成格、有无破格需综合透干与刑冲判断。
            </div>
            <span className="need-ai mt-[9px]">需 AI 深读</span>
          </div>
          <div className="panel p-[16px]" style={{ borderRadius: 10 }}>
            <div className="text-[0.875rem] font-semibold mb-[6px]" style={{ fontFamily: "var(--font-display)" }}>病药用神六维</div>
            <div className="text-[0.78125rem] text-[var(--ink-light)] leading-[1.6]">
              {bingyao.length ? bingyao.join("；") : "病、药与用神六维一致性判断涉及多规则交叉推理，规则层不承诺离线结论。"}
            </div>
            <span className="need-ai mt-[9px]">需 AI 深读</span>
          </div>
          <div className="panel p-[16px]" style={{ borderRadius: 10 }}>
            <div className="text-[0.875rem] font-semibold mb-[6px]" style={{ fontFamily: "var(--font-display)" }}>应期信号链</div>
            <div className="text-[0.78125rem] text-[var(--ink-light)] leading-[1.6]">
              {yingqi.length ? yingqi.join("；") : "具体年份的吉凶应期需结合大运流年逐层分析，规则层仅提供确定性作用标注。"}
            </div>
            <span className="need-ai mt-[9px]">需 AI 深读</span>
          </div>
        </div>
      </div>

      {/* ── 专业层折叠（demo .pro-toggle） ─────────── */}
      <div className="mb-[26px]">
        <div
          className={`pro-toggle${proOpen ? " open" : ""}`}
          role="button"
          tabIndex={0}
          aria-expanded={proOpen}
          onClick={() => setProOpen((v) => !v)}
          onKeyDown={(e) => e.key === "Enter" && setProOpen((v) => !v)}
        >
          <div className="l">📖 专业层 · 调候 / 旺衰 / 定格三件套明细（小白可跳过）</div>
          <div className="arrow">▸</div>
        </div>
        <div className={`pro-body${proOpen ? " open" : ""}`}>
          <div className="panel p-[16px_18px] mb-[16px]">
            <h4 className="text-[0.875rem] mb-[8px] text-[var(--brand)]">调候用神</h4>
            <div className="text-[0.8125rem] leading-[1.75]">{reading.tiaohou.note}</div>
            <div className="mt-[10px] pt-[8px] text-[0.71875rem] text-[var(--ink-light)] border-t border-dashed border-[var(--border-soft)]">
              来源：{reading.tiaohou.source || "mingli_rules · 调候表"} · 引擎 {meta.engineVersion}
            </div>
          </div>
          <div className="panel p-[16px_18px] mb-[16px]">
            <h4 className="text-[0.875rem] mb-[8px] text-[var(--brand)]">旺衰四项粗筛</h4>
            <div className="text-[0.8125rem] leading-[1.75]">
              得令：{ws.得令 ? "得令" : "不得令"}；得地：{ws.得地 ? "有根" : "不通根"}；得生：{ws.得生 ? "有印星" : "无印星"}；得助：{ws.得助 ? "有比劫" : "无比劫"}。
              四项综合判为「{ws.tendency}」，倾向判断而非精确量化分值。{ws.note}
            </div>
            <div className="mt-[10px] pt-[8px] text-[0.71875rem] text-[var(--ink-light)] border-t border-dashed border-[var(--border-soft)]">
              来源：mingli_rules · 旺衰四项规则 · 引擎 {meta.engineVersion}
            </div>
          </div>
          <div className="panel p-[16px_18px]">
            <h4 className="text-[0.875rem] mb-[8px] text-[var(--brand)]">月令定格</h4>
            <div className="text-[0.8125rem] leading-[1.75]">
              {reading.geju.依据}。暂以「{reading.geju.格局}」参考格局，最终定格需结合是否透干、有无破格等专业判断，属 AI 深读范围。{reading.geju.note}
            </div>
            <div className="mt-[10px] pt-[8px] text-[0.71875rem] text-[var(--ink-light)] border-t border-dashed border-[var(--border-soft)]">
              来源：mingli_rules · 格局定格规则 · 引擎 {meta.engineVersion}
            </div>
          </div>
        </div>
      </div>

      {/* ── 五行意象表 ─────────────────────────────── */}
      <div className="mb-[26px]">
        <div className="section-title">
          <h3>五行意象 · 生活中的参考</h3>
          <div className="line" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[0.84375rem] border-collapse min-w-[520px]">
            <thead>
              <tr className="text-left text-[0.75rem]" style={{ background: "var(--brand-light)", color: "var(--brand)" }}>
                <th className="py-[7px] px-[10px] font-medium">五行</th>
                <th className="py-[7px] px-[10px] font-medium">方位</th>
                <th className="py-[7px] px-[10px] font-medium">颜色</th>
                <th className="py-[7px] px-[10px] font-medium">环境</th>
                <th className="py-[7px] px-[10px] font-medium">意象</th>
              </tr>
            </thead>
            <tbody>
              {WUXING.map((w) => (
                <tr key={w} className="border-t border-[var(--border-soft)]">
                  <td className={`py-[7px] px-[10px] font-semibold el-${wxEl(w)}-t`} style={{ fontFamily: "var(--font-display)" }}>{w}</td>
                  <td className="py-[7px] px-[10px]">{reading.wuxing_life.detail[w]?.方位 ?? "—"}</td>
                  <td className="py-[7px] px-[10px]">{reading.wuxing_life.detail[w]?.颜色 ?? "—"}</td>
                  <td className="py-[7px] px-[10px]">{reading.wuxing_life.detail[w]?.环境 ?? "—"}</td>
                  <td className="py-[7px] px-[10px]">{reading.wuxing_life.detail[w]?.意象 ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="m-0 mt-[8px] text-[0.75rem] text-[var(--ink-light)]">* {reading.wuxing_life.note}</p>
      </div>

      {/* ── 证据条 + 免责（固定尾部） ──────────────── */}
      <div className="flex gap-[8px] flex-wrap mt-[14px]">
        <span className="ev-tag">规则引擎：{meta.engineName} {meta.engineVersion}</span>
        <span className="ev-tag">历法口径：{meta.policyVersion}</span>
        <span className="ev-tag">证据等级：S1（确定性规则）</span>
        <span className="ev-tag">不确定提示：格局/病药/应期未纳入</span>
      </div>

      <div className="disclaimer mt-[30px]">
        <b>说明</b>：{reading.disclaimer}{" "}
        <Link href="/privacy" className="no-underline" style={{ color: "var(--color-primary)" }}>
          查看全文 →
        </Link>
      </div>
    </div>
  );
}
