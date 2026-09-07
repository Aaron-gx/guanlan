"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { api, ApiError } from "@/lib/api";
import { gcj02ToWgs84 } from "@/lib/coord";

interface Luantou {
  center: { lat: number; lng: number };
  elevation_min: number; elevation_max: number; relief: number;
  terrain: string; form: string; conclusion: string; disclaimer: string;
  samples?: { lng: number; lat: number; elevation: number }[];
  data_source?: string;
  error?: string;
}
interface Feixing {
  period: string; 坐向: string;
  山星盘: Record<string, number>; 向星盘: Record<string, number>; 运盘: Record<string, number>;
  要点: string[]; note: string; error?: string;
}

const MOUNTAIN_OPTS = ["子", "癸", "丑", "艮", "寅", "甲", "卯", "乙", "辰", "巽", "巳", "丙",
  "午", "丁", "未", "坤", "申", "庚", "酉", "辛", "戌", "乾", "亥", "壬"];
const OPPOSITE: Record<string, string> = {
  子: "午", 午: "子", 癸: "丁", 丁: "癸", 丑: "未", 未: "丑", 艮: "坤", 坤: "艮",
  寅: "申", 申: "寅", 甲: "庚", 庚: "甲", 卯: "酉", 酉: "卯", 乙: "辛", 辛: "乙",
  辰: "戌", 戌: "辰", 巽: "乾", 乾: "巽", 巳: "亥", 亥: "巳", 丙: "壬", 壬: "丙",
};

/** 洛书九宫排布（上南下北，左东右西）：巽 离 坤 / 震 中 兑 / 艮 坎 乾 */
const FX_GRID = ["巽(东南)", "离(南)", "坤(西南)", "震(东)", "中", "兑(西)", "艮(东北)", "坎(北)", "乾(西北)"];

export default function FengshuiPage() {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapObj = useRef<maplibregl.Map | null>(null);
  const points = useRef<[number, number][]>([]); // [lng, lat]
  const markerRef = useRef<maplibregl.Marker[]>([]);

  const [count, setCount] = useState(0);
  const [luantou, setLuantou] = useState<Luantou | null>(null);
  const [zhou, setZhou] = useState("子");
  const [xiang, setXiang] = useState("午");
  const [feixing, setFeixing] = useState<Feixing | null>(null);
  const [areaName, setAreaName] = useState("");
  const [areaPerson, setAreaPerson] = useState("");
  const [persons, setPersons] = useState<{ id: number; name: string }[]>([]);
  const [savedMsg, setSavedMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!mapRef.current || mapObj.current) return;
    const map = new maplibregl.Map({
      container: mapRef.current,
      style: {
        version: 8,
        sources: {
          // 高德栅格瓦片（国内可直连；OSM 在国内超时）。坐标系 GCJ-02。
          amap: {
            type: "raster",
            tiles: [1, 2, 3, 4].map(
              (n) =>
                `https://webrd0${n}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}`,
            ),
            tileSize: 256,
            attribution: "© 高德地图",
          },
        },
        layers: [{ id: "amap", type: "raster", source: "amap" }],
      },
      center: [114.3, 30.5],
      zoom: 10,
    });
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.on("click", (e) => {
      // 底图是 GCJ-02：marker 用点击原坐标贴合底图；发给高程/后端的转 WGS-84。
      const gcj: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      const wgs = gcj02ToWgs84(gcj[0], gcj[1]);
      points.current.push(wgs);
      setCount(points.current.length);
      setLuantou(null);
      const m = new maplibregl.Marker({ color: "#1e3a34" }).setLngLat(gcj).addTo(map);
      markerRef.current.push(m);
    });
    mapObj.current = map;
    return () => {
      map.remove();
      mapObj.current = null;
    };
  }, []);

  function reset() {
    points.current = [];
    setCount(0);
    setLuantou(null);
    markerRef.current.forEach((m) => m.remove());
    markerRef.current = [];
  }

  async function analyze() {
    const pts = points.current;
    if (pts.length < 4) {
      setErr("请在地图上点击至少 4 个点圈出区域");
      return;
    }
    setBusy(true);
    setErr("");
    setLuantou(null);
    try {
      // 高程采样由后端代理完成（浏览器直连 opentopodata 会有跨域/代理问题）
      setLuantou(await api.post<Luantou>("/api/fengshui/luantou", { points: pts }));
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setBusy(false);
    }
  }

  async function runFeixing() {
    setBusy(true);
    setErr("");
    try {
      setFeixing(await api.post<Feixing>("/api/fengshui/feixing", {
        year: new Date().getFullYear(), zhou, xiang,
      }));
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : String(e2));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    api.get<{ id: number; name: string }[]>("/api/person").then(setPersons).catch(() => {});
  }, []);

  async function saveArea() {
    if (points.current.length < 4 || !luantou) return;
    setBusy(true);
    try {
      const ring = [...points.current, points.current[0]];
      await api.post("/api/fengshui/area", {
        name: areaName || "未命名地块",
        boundary: { type: "Polygon", coordinates: [ring] },
        analysis: luantou,
        person_id: areaPerson ? Number(areaPerson) : null,
      });
      setSavedMsg("已存档（含边界与分析结果）");
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : String(e2));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="w-full max-w-[1180px] 2xl:max-w-[1320px] mx-auto px-[var(--space-md)] md:px-[28px] py-[var(--space-xl)] md:py-[var(--space-3xl)] flex flex-col gap-[var(--space-lg)]">
      <h1 className="!text-[1.625rem] font-display font-semibold text-[var(--color-primary)] m-0">风水</h1>

      {/* 峦头：地图 + 结果双栏 */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-[var(--space-lg)] items-start">
        <section className="panel overflow-hidden">
          <div ref={mapRef} className="h-[420px] w-full" role="application" aria-label="圈地地图" />
          <div className="p-[var(--space-md)] flex flex-wrap items-center gap-[var(--space-sm)] border-t border-[var(--border-soft)]">
            <span className="text-[var(--text-sm)] text-[var(--color-ink-2)]">
              在地图上点击落点圈出地块（已落 {count} 点，≥4 点可分析）
            </span>
            <div className="flex gap-[var(--space-xs)] ml-auto">
              <button className="btn btn-ghost !h-9" onClick={reset}>清空</button>
              <button className="btn !h-9" onClick={analyze} disabled={busy} data-state={busy ? "loading" : undefined}>
                {busy ? "采样分析中…" : "峦头分析（高程采样）"}
              </button>
            </div>
          </div>
        </section>

        {/* 峦头结果 / 占位说明 */}
        <section className="panel p-[var(--space-lg)] flex flex-col gap-[var(--space-sm)] min-h-[240px]">
          <h2 className="label-caps m-0">峦头粗筛</h2>
          {luantou && !luantou.error ? (
            <>
              <p className="m-0 text-[var(--text-base)] leading-relaxed">{luantou.conclusion}</p>
              <ul className="m-0 p-0 list-none text-[var(--text-sm)] flex flex-col gap-[var(--space-2xs)]">
                <li className="flex justify-between"><span className="text-[var(--color-ink-3)]">地形</span><b>{luantou.terrain}</b></li>
                <li className="flex justify-between"><span className="text-[var(--color-ink-3)]">格局</span><b>{luantou.form}</b></li>
                <li className="flex justify-between"><span className="text-[var(--color-ink-3)]">高程</span><b className="data-mono">{luantou.elevation_min}–{luantou.elevation_max} 米</b></li>
                <li className="flex justify-between"><span className="text-[var(--color-ink-3)]">起伏</span><b className="data-mono">{luantou.relief} 米</b></li>
                <li className="flex justify-between"><span className="text-[var(--color-ink-3)]">中心点</span><b className="data-mono">{luantou.center.lat.toFixed(4)}, {luantou.center.lng.toFixed(4)}</b></li>
              </ul>
              <div className="mt-[var(--space-2xs)] flex flex-wrap items-center gap-[var(--space-xs)] pt-[var(--space-sm)] border-t border-[var(--border-soft)]">
                <input className="field !h-9 flex-1 min-w-[140px]" placeholder="地块名称（如：老家宅基）"
                  value={areaName} onChange={(e) => setAreaName(e.target.value)} />
                <select className="field !h-9" value={areaPerson} onChange={(e) => setAreaPerson(e.target.value)}>
                  <option value="">不关联人物</option>
                  {persons.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <button className="btn !h-9" onClick={saveArea} disabled={busy}>
                  {savedMsg ? savedMsg : "存入档案"}
                </button>
              </div>
              {/* 原始采样数据：证明结果是真算的，可逐点核对 */}
              {luantou.samples && luantou.samples.length > 0 && (
                <details className="text-[var(--text-xs)]">
                  <summary className="cursor-pointer text-[var(--color-ink-3)]">
                    原始高程采样（{luantou.samples.length} 点 · {luantou.data_source ?? "SRTM 公开高程"}）
                  </summary>
                  <div className="mt-[var(--space-2xs)] max-h-[160px] overflow-auto rounded-[6px] border border-[var(--border-soft)]">
                    <table className="w-full text-[var(--text-xs)]" style={{ borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ background: "var(--color-surface-2)" }}>
                          <th className="px-[8px] py-[4px] text-left font-normal">#</th>
                          <th className="px-[8px] py-[4px] text-left font-normal">纬度</th>
                          <th className="px-[8px] py-[4px] text-left font-normal">经度</th>
                          <th className="px-[8px] py-[4px] text-right font-normal">高程（米）</th>
                        </tr>
                      </thead>
                      <tbody>
                        {luantou.samples.map((s, i) => (
                          <tr key={i} style={{ borderBottom: "1px solid var(--border-soft)" }}>
                            <td className="px-[8px] py-[3px] data-mono">{i + 1}</td>
                            <td className="px-[8px] py-[3px] data-mono">{s.lat}</td>
                            <td className="px-[8px] py-[3px] data-mono">{s.lng}</td>
                            <td className="px-[8px] py-[3px] data-mono text-right">{s.elevation}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}
              <p className="m-0 text-[var(--text-xs)] text-[var(--color-ink-3)]">{luantou.disclaimer}</p>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-[var(--space-2xs)] text-center text-[var(--text-sm)] text-[var(--color-ink-3)] py-[var(--space-lg)]">
              <span className="ms-icon" style={{ fontSize: 28 }}>landscape</span>
              在左侧地图点 ≥4 个边界点后分析
            </div>
          )}
        </section>
      </div>

      {err && <div className="alert" role="alert">{err}</div>}

      {/* 理气：玄空飞星九宫格 */}
      <section className="panel p-[var(--space-lg)]">
        <div className="flex flex-wrap items-end justify-between gap-[var(--space-md)] mb-[var(--space-md)]">
          <h2 className="!text-[var(--text-xl)] m-0">玄空飞星（理气）</h2>
          <div className="flex flex-wrap items-end gap-[var(--space-sm)]">
            <label className="block">
              <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">坐山</span>
              <select className="field" value={zhou}
                onChange={(e) => { setZhou(e.target.value); setXiang(OPPOSITE[e.target.value]); }}>
                {MOUNTAIN_OPTS.map((m) => <option key={m}>{m}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="label-caps normal-case block text-[var(--color-ink-3)] mb-[var(--space-2xs)]">朝向</span>
              <select className="field" value={xiang}
                onChange={(e) => { setXiang(e.target.value); setZhou(OPPOSITE[e.target.value]); }}>
                {MOUNTAIN_OPTS.map((m) => <option key={m}>{m}</option>)}
              </select>
            </label>
            <button className="btn" onClick={runFeixing} disabled={busy} data-state={busy ? "loading" : undefined}>
              排盘（{new Date().getFullYear()}年）
            </button>
          </div>
        </div>

        {feixing && !feixing.error ? (
          <div className="grid grid-cols-1 lg:grid-cols-[420px_1fr] gap-[var(--space-lg)] items-start">
            {/* 传统飞星盘：上南下北，山星左/向星右/运星中下 */}
            <div>
              <p className="m-0 mb-[var(--space-xs)] text-[var(--text-sm)]">
                {feixing.坐向} · 当前 <b className="font-display text-[var(--color-primary)]">{feixing.period}</b>
              </p>
              <div className="grid grid-cols-3 gap-[var(--space-2xs)] max-w-[420px]">
                {FX_GRID.map((palace) => {
                  const [name, dir] = palace === "中" ? ["中", ""] : [palace.split("(")[0], palace.split("(")[1]?.replace(")", "") ?? ""];
                  return (
                    <div
                      key={palace}
                      className="panel p-[var(--space-2xs)] min-h-[108px] flex flex-col"
                      style={palace === "中" ? { background: "var(--color-surface-2)" } : undefined}
                    >
                      <div className="flex justify-between px-[2px]">
                        <b className="data-mono" style={{ color: "var(--wx-earth)" }}>{feixing.山星盘[palace] ?? "·"}</b>
                        <b className="data-mono" style={{ color: "var(--wx-water)" }}>{feixing.向星盘[palace] ?? "·"}</b>
                      </div>
                      <div className="font-display text-[var(--text-xl)] font-semibold text-center my-auto text-[var(--color-ink-2)]">
                        {feixing.运盘[palace] ?? "·"}
                      </div>
                      <div className="label-caps normal-case text-center text-[var(--color-ink-3)]">
                        {name}{dir && <span className="opacity-70"> · {dir}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="m-0 mt-[var(--space-2xs)] text-[var(--text-xs)] text-[var(--color-ink-3)]">
                上南下北：左上山星 / 右上向星 / 中央运星 · 山星土色、向星水色
              </p>
            </div>

            {/* 要点 */}
            <div className="flex flex-col gap-[var(--space-xs)]">
              <h3 className="label-caps m-0">盘面要点</h3>
              <ul className="m-0 pl-[var(--space-lg)] text-[var(--text-sm)] flex flex-col gap-[var(--space-2xs)]">
                {feixing.要点.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
              <p className="m-0 text-[var(--text-xs)] text-[var(--color-ink-2)]">{feixing.note}</p>
            </div>
          </div>
        ) : (
          <p className="m-0 text-[var(--text-sm)] text-[var(--color-ink-3)]">选择坐向后点「排盘」生成飞星盘。</p>
        )}
      </section>
    </main>
  );
}
