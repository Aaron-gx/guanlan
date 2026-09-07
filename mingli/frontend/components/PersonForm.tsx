"use client";

import { FormEvent, useMemo, useState } from "react";
import { api, ApiError, CityProvince, Person } from "@/lib/api";

/**
 * 档案表单（个人中心用，添加/编辑两用）：
 * 基本资料 + 可选的出生信息记录。出生信息存为档案快照（birth_profile），
 * 排盘表单选中该档案时自动回填；此处只建档不排盘。
 */
export default function PersonForm({
  provinces,
  initial,
  onSaved,
  onCancel,
}: {
  provinces: CityProvince[];
  initial?: Person | null;
  onSaved: (personId: number) => void;
  onCancel?: () => void;
}) {
  const editing = initial != null;
  const profile = initial?.birth_profile ?? null;

  const [name, setName] = useState(initial?.name ?? "");
  const [gender, setGender] = useState<"male" | "female">(
    (initial?.gender as "male" | "female") ?? "male"
  );
  const [relation, setRelation] = useState(initial?.relation ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [withBirth, setWithBirth] = useState(profile != null);
  const [calendarType, setCalendarType] = useState<"solar" | "lunar">(
    profile?.calendar_type === "lunar" ? "lunar" : "solar"
  );
  const [isLeap, setIsLeap] = useState(!!profile?.is_leap_month);
  const [year, setYear] = useState(profile?.year ?? 1990);
  const [month, setMonth] = useState(profile?.month ?? 5);
  const [day, setDay] = useState(profile?.day ?? 15);
  const [hour, setHour] = useState(profile?.hour ?? 10);
  const [minute, setMinute] = useState(profile?.minute ?? 0);
  const [province, setProvince] = useState(() => {
    const prov = profile?.birth_place?.split(" ")[0] ?? "";
    return provinces.some((x) => x.name === prov) ? prov : "";
  });
  const [city, setCity] = useState(() => profile?.birth_place?.split(" ")[1] ?? "");
  const [manualLon, setManualLon] = useState(false);
  const lon0 = profile?.longitude ?? "";
  const lon0Valid = typeof lon0 === "number" && lon0 > 0; // 0 为数据源占位（无坐标），视为未开真太阳时
  const [longitude, setLongitude] = useState<number | "">(lon0Valid ? lon0 : "");
  const [useTrueSolar, setUseTrueSolar] = useState(lon0Valid);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const cities = useMemo(
    () => provinces.find((p) => p.name === province)?.cities ?? [],
    [provinces, province]
  );

  function pickProvince(p: string) {
    setProvince(p);
    setCity("");
    const first = provinces.find((x) => x.name === p)?.cities?.[0];
    if (useTrueSolar && !manualLon) setLongitude(first && first.longitude > 0 ? first.longitude : "");
  }

  function pickCity(c: string) {
    setCity(c);
    const found = cities.find((x) => x.name === c);
    if (useTrueSolar && !manualLon) setLongitude(found && found.longitude > 0 ? found.longitude : "");
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const body: Record<string, unknown> = { name, gender, relation, note };
      if (withBirth) {
        body.birth_profile = {
          calendar_type: calendarType,
          year,
          month,
          day,
          hour,
          minute,
          is_leap_month: calendarType === "lunar" && isLeap,
          longitude: useTrueSolar && longitude !== "" ? Number(longitude) : null,
          birth_place: city ? `${province} ${city}` : "",
        };
      }
      const res = editing
        ? await api.patch<{ ok: boolean }>(`/api/person/${initial!.id}`, body)
        : await api.post<{ id: number }>("/api/person", body);
      onSaved(editing ? initial!.id : (res as { id: number }).id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "保存失败，请确认后端已启动");
      setLoading(false);
    }
  }

  const numField = "field w-full tabular-nums";

  return (
    <form onSubmit={onSubmit} className="panel p-[var(--space-xl)]" data-reveal>
      <h2 className="!text-[var(--text-xl)] mb-[var(--space-lg)]">
        {editing ? `编辑档案 · ${initial!.name}` : "添加档案"}
      </h2>

      {/* 基本 */}
      <div className="grid gap-[var(--space-md)] sm:grid-cols-3 mb-[var(--space-lg)]">
        <label className="block">
          <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]">称呼</span>
          <input
            className={numField}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="如：本人 / 父亲 / 张三"
            maxLength={40}
            required
          />
        </label>
        <div>
          <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]">性别</span>
          <div className="segmented w-full" role="group" aria-label="性别">
            <button
              type="button"
              className="flex-1"
              aria-pressed={gender === "male"}
              onClick={() => setGender("male")}
            >
              乾造·男
            </button>
            <button
              type="button"
              className="flex-1"
              aria-pressed={gender === "female"}
              onClick={() => setGender("female")}
            >
              坤造·女
            </button>
          </div>
        </div>
        <label className="block">
          <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]">与我的关系</span>
          <input
            className={numField}
            value={relation}
            onChange={(e) => setRelation(e.target.value)}
            placeholder="本人 / 家人 / 朋友（可选）"
            maxLength={40}
          />
        </label>
      </div>

      <label className="block mb-[var(--space-lg)]">
        <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-xs)]">备注</span>
        <textarea
          className="field w-full"
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="想记下的背景信息（可选）"
          maxLength={500}
        />
      </label>

      {/* 出生信息 */}
      <label className="flex items-center gap-[var(--space-xs)] mb-[var(--space-sm)] text-[var(--text-sm)]">
        <input
          type="checkbox"
          checked={withBirth}
          onChange={(e) => setWithBirth(e.target.checked)}
        />
        记录出生信息（记录后，排盘时选中该档案即可自动回填）
      </label>

      {withBirth && (
        <>
          <div className="mb-[var(--space-lg)]">
            <div className="flex items-center justify-between mb-[var(--space-xs)]">
              <span className="text-[var(--text-sm)]">历法</span>
              <div className="segmented">
                <button type="button" aria-pressed={calendarType === "solar"} onClick={() => setCalendarType("solar")}>
                  公历
                </button>
                <button type="button" aria-pressed={calendarType === "lunar"} onClick={() => setCalendarType("lunar")}>
                  农历
                </button>
              </div>
            </div>
            <div className="grid gap-[var(--space-md)] grid-cols-3 sm:grid-cols-5">
              <label className="block">
                <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">年</span>
                <input
                  type="number" min={1900} max={2100} className={numField} value={year}
                  onChange={(e) => setYear(+e.target.value)} required
                />
              </label>
              <label className="block">
                <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">月</span>
                <input
                  type="number" min={1} max={12} className={numField} value={month}
                  onChange={(e) => setMonth(+e.target.value)} required
                />
              </label>
              <label className="block">
                <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">日</span>
                <input
                  type="number" min={1} max={31} className={numField} value={day}
                  onChange={(e) => setDay(+e.target.value)} required
                />
              </label>
              <label className="block">
                <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">时（0–23）</span>
                <input
                  type="number" min={0} max={23} className={numField} value={hour}
                  onChange={(e) => setHour(+e.target.value)} required
                />
              </label>
              <label className="block">
                <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">分</span>
                <input
                  type="number" min={0} max={59} className={numField} value={minute}
                  onChange={(e) => setMinute(+e.target.value)} required
                />
              </label>
            </div>
            {calendarType === "lunar" && (
              <label className="flex items-center gap-[var(--space-xs)] mt-[var(--space-sm)] text-[var(--text-sm)] text-[var(--color-ink-2)]">
                <input type="checkbox" checked={isLeap} onChange={(e) => setIsLeap(e.target.checked)} />
                该月为闰月（不确定则不勾选，后端会给出提示）
              </label>
            )}
          </div>

          {/* 出生地 / 真太阳时 */}
          <div className="mb-[var(--space-xl)]">
            <label className="flex items-center gap-[var(--space-xs)] mb-[var(--space-sm)] text-[var(--text-sm)]">
              <input
                type="checkbox"
                checked={useTrueSolar}
                onChange={(e) => {
                  setUseTrueSolar(e.target.checked);
                  if (!e.target.checked) setLongitude("");
                }}
              />
              按出生地做真太阳时校正（推荐）
            </label>
            {useTrueSolar && (
              <div className="grid gap-[var(--space-md)] sm:grid-cols-3">
                <label className="block">
                  <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">省份</span>
                  <select
                    className={numField}
                    value={province}
                    onChange={(e) => pickProvince(e.target.value)}
                  >
                    <option value="">选择省份</option>
                    {provinces.map((p) => (
                      <option key={p.name} value={p.name}>{p.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">城市</span>
                  <select
                    className={numField}
                    value={city}
                    onChange={(e) => pickCity(e.target.value)}
                    disabled={!province}
                  >
                    <option value="">选择城市</option>
                    {cities.map((c) => (
                      <option key={c.name} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="flex items-center justify-between text-[var(--text-xs)] mb-[var(--space-2xs)]">
                    <span>经度（东经）</span>
                    <button
                      type="button"
                      className="text-[var(--color-ink-2)] underline underline-offset-2"
                      onClick={() => setManualLon((v) => !v)}
                    >
                      {manualLon ? "恢复城市表" : "手填"}
                    </button>
                  </span>
                  <input
                    type="number" step="0.1" min={70} max={140}
                    className={numField}
                    value={longitude}
                    disabled={!manualLon}
                    onChange={(e) => setLongitude(e.target.value === "" ? "" : +e.target.value)}
                    placeholder="自动带入"
                  />
                </label>
              </div>
            )}
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="text-[var(--text-sm)] text-[var(--color-danger)] mb-[var(--space-md)]">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-[var(--space-sm)]">
        <button className="btn" disabled={loading} data-state={loading ? "loading" : undefined}>
          {loading ? "保存中…" : editing ? "保存修改" : "添加档案"}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={loading}>
            取消
          </button>
        )}
      </div>
    </form>
  );
}
