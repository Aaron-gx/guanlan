/** 后端 API 客户端（同源代理，无需 CORS 头）。 */

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (res.status === 401 && typeof window !== "undefined" && !location.pathname.startsWith("/login")) {
    location.href = "/login";
    throw new ApiError(401, "未登录");
  }
  if (!res.ok) {
    let detail = `请求失败（${res.status}）`;
    try {
      const body = await res.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};

// ── 类型（与后端契约对齐） ──────────────────────────

/** 档案出生信息快照（最近一次排盘的原始输入），用于表单回填。 */
export interface BirthProfile {
  calendar_type: "solar" | "lunar";
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  is_leap_month?: boolean;
  longitude: number | null; // null = 未启用真太阳时
  birth_place?: string; // "省 市"
}

export interface Person {
  id: number;
  name: string;
  gender: "male" | "female";
  relation: string;
  note: string;
  birth_profile?: BirthProfile | null;
  created_at: string;
}

export interface NormalizedTime {
  policy_version: string;
  true_solar_datetime: string;
  true_solar_hour?: number;
  correction_minutes: number;
  longitude_correction_minutes: number;
  equation_of_time_minutes: number;
  hour_branch: string;
  crossed_date_boundary: boolean;
  warnings: string[];
  birth_place?: string;
  longitude?: number | null;
}

export interface DayunItem {
  干支: string;
  起: number;
  止: number;
}

export interface BaziChart {
  id: number;
  person_id: number;
  system: string;
  engine_name: string;
  engine_version: string;
  calendar_policy_version: string;
  chart_schema_version: string;
  input_raw: Record<string, unknown>;
  input_normalized: NormalizedTime;
  chart: {
    四柱: Record<"年" | "月" | "日" | "时", string>;
    五行: Record<string, string>;
    纳音: Record<string, string>;
    十神: Record<string, string>;
    藏干: Record<string, string[]>;
    空亡: { 年柱: string; 日柱: string };
    十二长生: string;
    神煞: Record<string, Record<string, unknown>>;
    天月二德: { 天德: string | null; 月德: string | null };
    起运: { 年: number; 月: number; 天: number; 时: number };
    大运: DayunItem[];
    旺衰四项: Record<string, unknown> & {
      日主: string;
      日主五行: string;
      月令地势: string;
      得令: boolean;
      得地: boolean;
      得生: boolean;
      得助: boolean;
    };
    月令定格: { 格局: string; 依据: string };
  };
  warnings: string[];
  person?: { id: number; name: string; gender: string; relation: string };
  computed_at: string;
}

export interface RuleReading {
  id: number;
  chart_id: number;
  ri_gan: string;
  ri_wuxing: string;
  tiaohou: { yongshen: string[]; note: string; confidence: string; source: string };
  wangshuai: {
    日主: string;
    日主五行: string;
    月令地势: string;
    得令: boolean;
    得地: boolean;
    得生: boolean;
    得助: boolean;
    tendency: string;
    confidence: string;
    note: string;
  };
  geju: { 格局: string; 依据: string; confidence: string; note: string };
  wuxing_counts: Record<string, number>;
  wuxing_life: {
    confidence: string;
    note: string;
    detail: Record<string, { 方位: string; 颜色: string; 环境: string; 意象: string }>;
  };
  needs_ai: string[];
  disclaimer: string;
}

export interface CityProvince {
  name: string;
  cities: { name: string; longitude: number }[];
}
