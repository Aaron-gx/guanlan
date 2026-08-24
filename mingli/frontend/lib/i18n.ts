"use client";

/** 轻量双语（中/英）：覆盖界面 chrome（导航/页题/常用按钮），与原项目 locales.ts 同范围。
 * 命理内容本身（批断/规则术语）保持中文——翻译命理术语无意义且原文即文化载体。 */

import { useCallback, useEffect, useState } from "react";

export type Locale = "zh" | "en";

const DICT: Record<string, [string, string]> = {
  // 品牌/导航
  "app.name": ["观澜", "Guanlan"],
  "app.subtitle": ["命理研究工作台", "Metaphysics Workbench"],
  "nav.paipan": ["排盘", "Charts"],
  "nav.profile": ["档案", "Profiles"],
  "nav.daily": ["今日", "Today"],
  "nav.kline": ["K线", "K-Line"],
  "nav.zeri": ["择日", "Dates"],
  "nav.heming": ["姻缘", "Marriage"],
  "nav.ziwei": ["紫微", "Ziwei"],
  "nav.liuyao": ["六爻", "Liuyao"],
  "nav.meihua": ["梅花", "Meihua"],
  "nav.qimen": ["奇门", "Qimen"],
  "nav.fengshui": ["风水", "Fengshui"],
  "nav.cases": ["案例", "Cases"],
  "nav.guide": ["手册", "Guide"],
  "nav.verify": ["验证本", "Verify"],
  "nav.settings": ["设置", "Settings"],
  "nav.logout": ["退出登录", "Log out"],
  "nav.search": ["搜索", "Search"],
  "nav.group.ming": ["推命", "Fate"],
  "nav.group.bu": ["占卜", "Divination"],
  "nav.group.zeji": ["择吉", "Auspicious"],
  "nav.group.research": ["研究", "Research"],
  // 通用
  "common.loading": ["读取中…", "Loading…"],
  "common.back": ["返回", "Back"],
  // 登录
  "login.user": ["用户名", "Username"],
  "login.pass": ["密码", "Password"],
  "login.submit": ["进入观澜", "Enter"],
  // K线页
  "kline.title": ["人生K线", "Life K-Line"],
  "kline.yearly": ["流年大运 K线 · 1–100 岁（虚岁）", "Yearly K-Line · Ages 1–100"],
  "kline.monthly": ["流月 K线", "Monthly K-Line"],
  "kline.daily": ["流日 K线 · 61天", "Daily K-Line · 61 Days"],
  "kline.ai": ["AI 深批 K线", "AI Deep Read"],
  "kline.report": ["年度深读 · 机会与低谷", "Annual Outlook"],
  "kline.web3": ["Web3 运势 · 偏财视角", "Web3 Fortune"],
  "kline.table": ["数据表格", "Data Table"],
  "kline.export": ["导出HTML", "Export HTML"],
  "kline.poster": ["分享海报", "Share Poster"],
  "kline.print": ["打印", "Print"],
  "kline.score": ["今日评分", "Today's Score"],
  "kline.similar": ["相似名人盘", "Similar Charts"],
  // 案例页
  "cases.title": ["名人案例库", "Celebrity Cases"],
  "cases.compare": ["与我的盘对比", "Compare with Mine"],
  "cases.analyze": ["AI 全量分析", "AI Full Analysis"],
  // 今日页
  "daily.title": ["今日速览", "Today"],
  // 设置页
  "settings.title": ["设置", "Settings"],
  // 搜索页
  "search.title": ["搜索", "Search"],
  "search.placeholder": ["搜索人物 / 名人案例…", "Search profiles / cases…"],
  "search.persons": ["人物档案", "Profiles"],
  "search.cases": ["名人案例", "Cases"],
  "search.empty": ["没有匹配结果", "No results"],
};

const LS_KEY = "guanlan_locale";

export function useLocale() {
  const [locale, setLocaleState] = useState<Locale>("zh");

  useEffect(() => {
    const saved = (typeof window !== "undefined" && localStorage.getItem(LS_KEY)) as Locale | null;
    if (saved === "en" || saved === "zh") setLocaleState(saved);
  }, []);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    try {
      localStorage.setItem(LS_KEY, l);
    } catch {
      /* ignore */
    }
  }, []);

  const t = useCallback(
    (key: string): string => {
      const entry = DICT[key];
      if (!entry) return key;
      return locale === "en" ? entry[1] : entry[0];
    },
    [locale]
  );

  return { locale, setLocale, t };
}
