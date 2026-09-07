"use client";

/** 名人案例库：分类筛选 + 卡片列表。 */

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, CasesResponse, CelebrityCaseItem } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { ganWx, zhiWx, WX_COLOR } from "@/components/wuxing";

export default function CasesPage() {
  const [data, setData] = useState<CasesResponse | null>(null);
  const [cat, setCat] = useState("");
  const [err, setErr] = useState("");
  const { t } = useLocale();

  useEffect(() => {
    api
      .get<CasesResponse>("/api/cases")
      .then(setData)
      .catch((e) => setErr(String(e.message ?? e)));
  }, []);

  const list = useMemo<CelebrityCaseItem[]>(
    () => (data ? data.cases.filter((c) => !cat || c.category === cat) : []),
    [data, cat]
  );

  return (
    <main className="max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] pt-[32px] pb-[80px]">
      <div className="mb-[18px]">
        <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--ink)] m-0">{t("cases.title")}</h1>
        <p className="m-0 mt-[4px] text-[0.8125rem] text-[var(--ink-light)]">
          人物 / 公司 / 产品 / 币种 / 时代，皆可为盘。排盘由观澜引擎计算（真太阳时口径），评分同人生K线口径。
        </p>
      </div>

      {err && <div className="alert" role="alert">{err}</div>}
      {!data && !err && <div className="text-[0.875rem] text-[var(--ink-light)]">案例读取中…</div>}

      {data && (
        <>
          {/* 分类筛选 */}
          <div className="flex flex-wrap gap-[6px] mb-[16px]">
            <button
              className="badge cursor-pointer"
              aria-pressed={cat === ""}
              onClick={() => setCat("")}
              style={cat === "" ? { background: "var(--brand)", color: "var(--on-brand)", borderColor: "transparent" } : undefined}
            >
              全部（{data.total}）
            </button>
            {data.categories.map((c) => (
              <button
                key={c}
                className="badge cursor-pointer"
                aria-pressed={cat === c}
                onClick={() => setCat(c)}
                style={cat === c ? { background: "var(--brand)", color: "var(--on-brand)", borderColor: "transparent" } : undefined}
              >
                {c}
              </button>
            ))}
          </div>

          {/* 卡片网格 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-[14px]">
            {list.map((c) => (
              <Link
                key={c.id}
                href={`/cases/${c.id}`}
                className="panel p-[16px] no-underline flex flex-col gap-[10px] hover:border-[var(--brand)]"
                style={{ transition: "none" }}
              >
                <div className="flex items-start justify-between gap-[8px]">
                  <div className="min-w-0">
                    <div className="font-display text-[1rem] font-semibold text-[var(--ink)] truncate">{c.name}</div>
                    <div className="text-[0.6875rem] text-[var(--ink-light)] truncate">
                      {c.name_en} · {c.birth_date.slice(0, 10)}
                    </div>
                  </div>
                  <span className="badge shrink-0">{c.category}</span>
                </div>

                {/* 四柱迷你行 */}
                {c.four_pillars && Object.keys(c.four_pillars).length > 0 && (
                  <div className="flex gap-[6px]">
                    {(["年", "月", "日", "时"] as const).map((k) => {
                      const gz = c.four_pillars[k] ?? "";
                      if (!gz) return null;
                      return (
                        <span key={k} className="gz-wrap" style={{ fontSize: "0.8125rem" }}>
                          <b style={{ color: WX_COLOR[ganWx(gz[0])] }}>{gz[0]}</b>
                          <b style={{ color: WX_COLOR[zhiWx(gz[1])] }}>{gz[1]}</b>
                        </span>
                      );
                    })}
                  </div>
                )}

                <p className="m-0 text-[0.75rem] text-[var(--ink-light)] leading-[1.7] line-clamp-2">{c.description}</p>

                <div className="flex items-center justify-between mt-auto">
                  <span className="text-[0.75rem] text-[var(--ink-light)]">日主 {c.day_master}（{c.day_master_element}）</span>
                  {c.avg_score != null && <span className="badge data-mono">均分 {c.avg_score}</span>}
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
