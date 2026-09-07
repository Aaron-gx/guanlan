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
  owner_username?: string;
  is_owner?: boolean;
  is_primary?: boolean;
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
  cities: { name: string; longitude: number; districts?: { name: string; longitude: number }[] }[];
}

// ── 人生K线（与后端 kline 服务契约对齐） ─────────────────────

export interface KLinePoint {
  age: number;
  year: number;
  ganZhi: string;
  daYun: string;
  open: number;
  close: number;
  high: number;
  low: number;
  score: number;
  reason: string;
  source: "local" | "ai";
  ma5?: number | null;
  ma10?: number | null;
  /** 月度点专有 */
  month?: number;
  label?: string;
}

export interface KLineYearBrief {
  age: number;
  year: number;
  ganZhi: string;
  score: number;
  reason: string;
}

export interface KLineYearly {
  points: KLinePoint[];
  best_years: KLineYearBrief[];
  worst_years: KLineYearBrief[];
  summary: {
    avg_score: number;
    theme: string;
    lucky_years_count: number;
    tough_years_count: number;
  };
  dayun_periods: { name: string; 起: number; 止: number; avg_score: number }[];
  policy_version: string;
  note: string;
}

export interface KLineMonthly {
  points: (KLinePoint & { theme?: string })[];
  best_months: { label: string; ganZhi: string; score: number; reason: string }[];
  worst_months: { label: string; ganZhi: string; score: number; reason: string }[];
  current_month?: {
    label: string;
    theme: string;
    key_dates: { date: string; day: number; ganZhi: string; score: number; event: string }[];
  };
  policy_version: string;
  note: string;
}

export interface DailyFortuneScore {
  day_ganzhi: string;
  overall_score: number;
  aspects: { career: number; wealth: number; relationship: number; health: number };
  basis: string;
  lucky_numbers?: number[];
  lucky_colors?: string[];
  auspicious_hours?: string[];
  advice?: string[];
  warnings?: string[];
  policy_version: string;
  note: string;
}

/** AI 深批结果（SSE complete 事件或 GET 里的 ai_reading.content）。 */
export interface KLineAiResult {
  from_cache: boolean;
  mode: "ai" | "fallback";
  reading_id: number | null;
  imported?: boolean;
  agents?: Record<string, boolean>;
  summary?: string;
  points: KLinePoint[];
  key_years?: { year: number; age: number; type: string; reason: string }[];
  advice?: string[];
  crypto_deep?: Record<string, unknown> | null;
  policy_version: string;
  prompt_version?: number;
  warnings: string[];
  best_years?: KLineYearBrief[];
  worst_years?: KLineYearBrief[];
  avg_score?: number;
  dayun_periods?: KLineYearly["dayun_periods"];
}

export interface KLineResponse {
  chart_id: number;
  person: { id: number; name: string; gender: string | null } | null;
  engine_name: string;
  engine_version: string;
  four_pillars: Record<"年" | "月" | "日" | "时", string>;
  dayun: DayunItem[];
  yearly: KLineYearly;
  monthly: KLineMonthly;
  daily_score: DailyFortuneScore;
  crypto_local: CryptoFortuneLocal;
  ai_reading: { id: number; content: KLineAiResult; computed_at: string } | null;
}

export interface DailyKlinePoint extends KLinePoint {
  date: string;
  quality: "大吉" | "吉" | "平" | "小凶" | "大凶";
}

export interface DailyKlineResponse {
  points: DailyKlinePoint[];
  best_days: { date: string; label: string; ganZhi: string; score: number; reason: string }[];
  worst_days: { date: string; label: string; ganZhi: string; score: number; reason: string }[];
  avg_score: number;
  policy_version: string;
  note: string;
}

export interface YearlyReport {
  year: number;
  months: { month: number; ganZhi: string; score: number }[];
  favorable_months: number[];
  challenging_months: number[];
  opportunities: { year: number; sector: string; potential: string; basis: string }[];
  crisis_times: { start_year: number; end_year: number; severity: string; description: string; mitigation: string }[];
  zodiac_compatibility: { year_zodiac: string; favorable: string[]; challenging: string[]; neutral_note: string };
  policy_version: string;
  note: string;
}

export interface CryptoFortuneLocal {
  wealth_element: string;
  wealth_strength: string;
  wealth_ratio: number;
  trade_style: string;
  style_tip: string;
  rich_years: { year: number; score: number; basis: string }[];
  risk_years: { year: number; score: number; basis: string }[];
  policy_version: string;
  note: string;
  disclaimer: string;
}

export interface KlinePromptResponse {
  chart_id: number;
  prompt_version: number;
  text: string;
  expected_fields: string[];
  note: string;
}

export interface CelebrityAnalysis {
  summary?: string;
  summaryScore?: number;
  personality?: string;
  personalityScore?: number;
  career?: string;
  careerScore?: number;
  wealth?: string;
  wealthScore?: number;
  marriage?: string;
  marriageScore?: number;
  health?: string;
  healthScore?: number;
  keyFindings?: string[];
  disclaimer?: string;
}

// ── 名人案例库 ─────────────────────────────────────

export interface CelebrityCaseItem {
  id: number;
  slug: string;
  name: string;
  name_en: string;
  category: string;
  gender: string;
  birth_date: string;
  birth_place: string;
  four_pillars: Record<string, string>;
  day_master: string;
  day_master_element: string;
  avg_score: number | null;
  description: string;
  tags: string[];
  /** 详情专有 */
  chart_digest?: {
    日主?: string;
    日主五行?: string;
    十神?: Record<string, string>;
    大运?: DayunItem[];
    engine_name?: string;
    engine_version?: string;
  };
  kline_summary?: {
    best_years: KLineYearBrief[];
    worst_years: KLineYearBrief[];
    avg_score: number;
    theme: string;
    policy_version: string;
  };
  similarity?: {
    match_points: number;
    max_points: number;
    percentage: number;
    details: { pillar: string; mine: string; theirs: string; points: number; max: number; note: string }[];
    interpretation: string;
  };
}

export interface CasesResponse {
  total: number;
  categories: string[];
  cases: CelebrityCaseItem[];
}

export interface SimilarCasesResponse {
  chart_id: number;
  my_pillars: Record<string, string>;
  matches: CelebrityCaseItem[];
}
