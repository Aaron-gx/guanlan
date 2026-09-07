"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, BirthProfile, CityProvince, Person } from "@/lib/api";

/**
 * 出生信息录入（demo .form-panel）：档案选择 → 称呼/性别/关系 → 历法/闰月 → 日期时辰 → 出生地 → 经度 → 真太阳时。
 * 选中已有档案自动回填出生信息并复用档案，不重复填写/建档。
 */
export default function BirthForm({
  provinces,
  persons,
  preselectId,
  onPreselectDone,
}: {
  provinces: CityProvince[];
  persons: Person[] | null;
  preselectId?: number | null;
  onPreselectDone?: () => void;
}) {
  const router = useRouter();

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [gender, setGender] = useState<"male" | "female">("male");
  const [relation, setRelation] = useState("");
  const [calendarType, setCalendarType] = useState<"solar" | "lunar">("solar");
  const [isLeap, setIsLeap] = useState(false);
  const [year, setYear] = useState(1990);
  const [month, setMonth] = useState(5);
  const [day, setDay] = useState(15);
  const [hour, setHour] = useState(10);
  const [minute, setMinute] = useState(0);
  const [province, setProvince] = useState("");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [manualLon, setManualLon] = useState(false);
  const [longitude, setLongitude] = useState<number | "">("");
  const [useTrueSolar, setUseTrueSolar] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const cities = useMemo(
    () => provinces.find((p) => p.name === province)?.cities ?? [],
    [provinces, province]
  );

  const districts = useMemo(
    () => cities.find((c) => c.name === city)?.districts ?? [],
    [cities, city]
  );

  const selected = useMemo(
    () => (selectedId == null ? null : persons?.find((p) => p.id === selectedId) ?? null),
    [persons, selectedId]
  );

  function applyProfile(profile: BirthProfile) {
    setCalendarType(profile.calendar_type === "lunar" ? "lunar" : "solar");
    setYear(profile.year);
    setMonth(profile.month);
    setDay(profile.day);
    setHour(profile.hour);
    setMinute(profile.minute);
    setIsLeap(!!profile.is_leap_month);
    setManualLon(false);
    const lon = profile.longitude;
    // 经度 0 视为无效占位（个别新区县无坐标数据），回退为「未开启真太阳时」
    const lonValid = lon != null && lon > 0;
    setUseTrueSolar(lonValid);
    setLongitude(lonValid ? lon : "");
    const [prov, city2 = "", dist = ""] = (profile.birth_place ?? "").split(" ");
    setProvince(provinces.some((x) => x.name === prov) ? prov : "");
    setCity(city2);
    setDistrict(dist);
  }

  function applyPerson(p: Person) {
    setSelectedId(p.id);
    setName(p.name);
    setGender(p.gender);
    setRelation(p.relation);
    if (p.birth_profile) applyProfile(p.birth_profile);
  }

  function pickPerson(value: string) {
    if (value === "") {
      setSelectedId(null);
      return;
    }
    const p = persons?.find((x) => x.id === +value);
    if (p) applyPerson(p);
  }

  useEffect(() => {
    if (preselectId == null || !persons) return;
    const p = persons.find((x) => x.id === preselectId);
    if (p) applyPerson(p);
    onPreselectDone?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectId, persons]);

  /** 自动带出经度：仅当地点有有效坐标（>0）时写入，0 为数据源占位（无坐标），回退空值防误用。 */
  const lonOf = (found?: { longitude: number }) => (found && found.longitude > 0 ? found.longitude : "");

  function pickProvince(p: string) {
    setProvince(p);
    setCity("");
    setDistrict("");
    const first = provinces.find((x) => x.name === p)?.cities?.[0];
    if (useTrueSolar && !manualLon) setLongitude(lonOf(first));
  }

  function pickCity(c: string) {
    setCity(c);
    setDistrict("");
    const found = cities.find((x) => x.name === c);
    if (useTrueSolar && !manualLon) setLongitude(lonOf(found));
  }

  function pickDistrict(d: string) {
    setDistrict(d);
    const found = districts.find((x) => x.name === d);
    if (useTrueSolar && !manualLon) {
      // 个别新区县无坐标（0 占位）：回退到所属市经度，而非置空
      const fallback = cities.find((x) => x.name === city);
      setLongitude(lonOf(found) || lonOf(fallback));
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      let personId = selectedId;
      if (personId == null) {
        const person = await api.post<{ id: number }>("/api/person", {
          name,
          gender,
          relation,
        });
        personId = person.id;
      }
      const chart = await api.post<{ id: number }>("/api/chart/bazi", {
        person_id: personId,
        calendar_type: calendarType,
        year,
        month,
        day,
        hour,
        minute,
        is_leap_month: calendarType === "lunar" && isLeap,
        longitude: useTrueSolar && longitude !== "" ? Number(longitude) : null,
        birth_place: city ? `${province} ${city}${district ? ` ${district}` : ""}` : "",
        gender,
      });
      router.push(`/chart/${chart.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "提交失败，请确认后端已启动");
      setLoading(false);
    }
  }

  // demo 表单行样式（.f-row / .f-split）
  const fRow = "mb-[14px]";
  const fLabel = "block text-[0.8125rem] text-[var(--ink-light)] mb-[6px] tracking-[0.03em]";
  const fSplit = "grid grid-cols-2 gap-[10px]";
  const numField = "field w-full tabular-nums";
  const locked = selectedId != null;

  return (
    <form onSubmit={onSubmit} className="panel p-[16px] sm:p-[24px] block">
      <h3 className="!text-[0.9375rem] mb-[18px]">新建人物档案</h3>

      {/* 档案选择（复用已有档案） */}
      <div className={fRow}>
        <label className={fLabel}>选择档案</label>
        <select className="field" value={selectedId ?? ""} onChange={(e) => pickPerson(e.target.value)}>
          <option value="">＋ 新建档案（手动填写下方信息）</option>
          {(persons ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.gender === "male" ? "乾造" : "坤造"}
              {p.relation ? ` · ${p.relation}` : ""}
            </option>
          ))}
        </select>
        {selected && (
          <p className="m-0 mt-[6px] text-[0.75rem] text-[var(--ink-light)]">
            {selected.birth_profile
              ? "已回填该档案的出生信息，可直接排盘或调整后再排"
              : "该档案还没有出生信息，请补填（提交后自动记住）"}
          </p>
        )}
      </div>

      {/* 称呼 / 性别+关系 */}
      {!locked && (
        <>
          <div className={fRow}>
            <label className={fLabel}>称呼</label>
            <input
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="如：本人 / 阿明 / 妈妈"
              maxLength={40}
              required
            />
          </div>
          <div className={fSplit}>
            <div className={fRow}>
              <span className={fLabel}>性别</span>
              <div className="segmented" role="group" aria-label="性别">
                <button type="button" aria-pressed={gender === "male"} onClick={() => setGender("male")}>男</button>
                <button type="button" aria-pressed={gender === "female"} onClick={() => setGender("female")}>女</button>
              </div>
            </div>
            <div className={fRow}>
              <label className={fLabel}>与我的关系</label>
              <input
                className="field"
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                placeholder="本人 / 家人 / 朋友"
                maxLength={40}
              />
            </div>
          </div>
        </>
      )}

      {/* 历法 + 闰月确认 */}
      <div className={fRow}>
        <span className={fLabel}>历法</span>
        <div className="flex gap-[10px] items-center flex-wrap">
          <div className="segmented">
            <button type="button" aria-pressed={calendarType === "solar"} onClick={() => setCalendarType("solar")}>公历</button>
            <button type="button" aria-pressed={calendarType === "lunar"} onClick={() => setCalendarType("lunar")}>农历</button>
          </div>
          {calendarType === "lunar" && (
            <label className="flex items-center gap-[8px] text-[0.8125rem] text-[var(--ink-light)] cursor-pointer">
              <input
                type="checkbox"
                className="accent-[var(--brand)] w-[14px] h-[14px]"
                checked={isLeap}
                onChange={(e) => setIsLeap(e.target.checked)}
              />
              此月为闰月
            </label>
          )}
        </div>
      </div>

      {/* 出生日期时间（每框带单位小标；手机窄屏自动换行，年框加宽防截断） */}
      <div className={fRow}>
        <label className={fLabel}>出生日期 · 时间（按{calendarType === "solar" ? "公历" : "农历"}填写）</label>
        <div className="flex flex-wrap gap-[6px]">
          {([
            ["年", year, (v: number) => setYear(v), 1900, 2100],
            ["月", month, (v: number) => setMonth(v), 1, 12],
            ["日", day, (v: number) => setDay(v), 1, 31],
            ["时", hour, (v: number) => setHour(v), 0, 23],
            ["分", minute, (v: number) => setMinute(v), 0, 59],
          ] as const).map(([unit, val, set, min, max]) => (
            <div key={unit} className={unit === "年" ? "flex-[1.4_1_64px]" : "flex-[1_1_50px]"}>
              <input
                type="number" min={min} max={max}
                className={numField}
                value={val}
                onChange={(e) => set(e.target.value === "" ? min : +e.target.value)}
                aria-label={unit} required
              />
              <div className="text-[0.6875rem] text-[var(--ink-light)] text-center mt-[3px]">{unit}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 出生地：省 → 市 → 区县（可选，区县带更精确的经度；手机竖排、平板起三列） */}
      <div className={fRow}>
        <label className={fLabel}>出生地</label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-[8px]">
          <select className="field" value={province} onChange={(e) => pickProvince(e.target.value)}>
            <option value="">选择省份</option>
            {provinces.map((p) => (
              <option key={p.name} value={p.name}>{p.name}</option>
            ))}
          </select>
          <select className="field" value={city} onChange={(e) => pickCity(e.target.value)} disabled={!province}>
            <option value="">城市</option>
            {cities.map((c) => (
              <option key={c.name} value={c.name}>{c.name}</option>
            ))}
          </select>
          <select className="field" value={district} onChange={(e) => pickDistrict(e.target.value)} disabled={!city || districts.length === 0}>
            <option value="">{districts.length ? "区/县（可选）" : "（无区县数据）"}</option>
            {districts.map((d) => (
              <option key={d.name} value={d.name}>{d.name}</option>
            ))}
          </select>
        </div>
        {city && districts.length > 0 && (
          <p className="m-0 mt-[6px] text-[0.75rem] text-[var(--ink-light)]">
            选到区/县后经度按县府所在地取值（比市级更精确）；出生时间贴近整点或时辰交界时建议选到县。
          </p>
        )}
      </div>

      {/* 经度 + 时区（只读展示） */}
      <div className={fSplit}>
        <div className={fRow}>
          <label className={`${fLabel} flex items-center justify-between`}>
            <span>经度（东经）</span>
            <button
              type="button"
              className="text-[var(--ink-light)] underline underline-offset-2 bg-transparent border-none cursor-pointer p-0 text-[0.75rem]"
              onClick={() => setManualLon((v) => !v)}
            >
              {manualLon ? "恢复城市表" : "手填"}
            </button>
          </label>
          <input
            type="number" step="0.1" min={70} max={140}
            className={`${numField} text-right`}
            value={longitude}
            disabled={!manualLon}
            onChange={(e) => setLongitude(e.target.value === "" ? "" : +e.target.value)}
            placeholder="选城市后自动带入"
          />
        </div>
        <div className={fRow}>
          <label className={fLabel}>时区</label>
          <input className="field" value="Asia/Shanghai" disabled />
        </div>
      </div>

      {/* 真太阳时开关 */}
      <div className="flex items-center justify-between py-[12px] mt-[4px] mb-[14px] border-y border-dashed border-[var(--border)]">
        <div>
          <div className="text-[0.84375rem] text-[var(--ink)]">真太阳时校正</div>
          <div className="text-[0.75rem] text-[var(--ink-light)] mt-[2px]">根据出生地经度自动调整平太阳时</div>
        </div>
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            className="sr-only peer"
            type="checkbox"
            checked={useTrueSolar}
            onChange={(e) => {
              setUseTrueSolar(e.target.checked);
              if (!e.target.checked) setLongitude("");
            }}
          />
          <div className="w-[40px] h-[22px] bg-[var(--surface-container-highest)] rounded-full peer peer-checked:after:translate-x-[18px] after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-[18px] after:w-[18px] peer-checked:bg-[var(--brand)]" />
        </label>
      </div>

      {error && (
        <p role="alert" className="m-0 mb-[10px] text-[0.84375rem] text-[var(--fire)]">
          {error}
        </p>
      )}

      <button className="btn w-full" disabled={loading} data-state={loading ? "loading" : undefined}>
        {loading ? "排盘计算中…" : "提交并标准化时间"}
      </button>

      <div className="text-[0.75rem] text-[var(--ink-light)] mt-[10px] leading-[1.7] border-t border-dashed border-[var(--border)] pt-[12px]">
        农历闰月无法确认时会提示待确认，不会按普通月处理。
      </div>
    </form>
  );
}
