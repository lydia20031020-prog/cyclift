/**
 * 循力 CycLift — 领域模型
 *
 * 健康与训练内容留在用户设备上（localStorage），不上传服务器。
 * 日期一律用本地时区的 'YYYY-MM-DD' 字符串，避免 UTC 偏移导致「差一天」。
 */

export type ISODate = string; // 'YYYY-MM-DD'

/* --------------------------------- 训练分化 -------------------------------- */

/** 三分化的三个轮次槽位。具体练什么由 SplitPlan.slots 决定。 */
export type SplitSlot = "A" | "B" | "C";

export type SplitPreset = "push-pull-legs" | "upper-lower-full" | "custom";

export interface SplitPlan {
  preset: SplitPreset;
  /** A/B/C 各自的显示名，例如 { A: '推', B: '拉', C: '腿' } */
  slots: Record<SplitSlot, string>;
  /** 每个槽位涉及的主要肌群，用于「避免连续高强度」判断 */
  muscles: Record<SplitSlot, string[]>;
}

export const SPLIT_PRESETS: Record<
  Exclude<SplitPreset, "custom">,
  Omit<SplitPlan, "preset">
> = {
  "push-pull-legs": {
    slots: { A: "推", B: "拉", C: "腿" },
    muscles: {
      A: ["胸", "肩", "肱三头"],
      B: ["背", "肱二头", "后束"],
      C: ["股四头", "臀", "腘绳", "小腿"],
    },
  },
  "upper-lower-full": {
    slots: { A: "上肢", B: "下肢", C: "全身" },
    muscles: {
      A: ["胸", "背", "肩", "手臂"],
      B: ["股四头", "臀", "腘绳", "小腿"],
      C: ["全身"],
    },
  },
};

/* --------------------------------- 有氧类型 -------------------------------- */

export type CardioType =
  | "run"
  | "bike"
  | "swim"
  | "incline"
  | "rope"
  | "row"
  | "walk"
  | "other";

export const CARDIO_LABELS: Record<CardioType, string> = {
  run: "跑步",
  bike: "骑行",
  swim: "游泳",
  incline: "爬坡",
  rope: "跳绳",
  row: "划船机",
  walk: "快走",
  other: "其他",
};

/** 该有氧方式是否主要靠腿部驱动 —— 用于与腿日错开安排。 */
export const LEG_DOMINANT_CARDIO: CardioType[] = [
  "run",
  "bike",
  "incline",
  "rope",
];

/* --------------------------------- 用户档案 -------------------------------- */

export type TrainingGoal = "muscle" | "fatloss" | "shape" | "endurance";

export const GOAL_LABELS: Record<TrainingGoal, string> = {
  muscle: "增肌",
  fatloss: "减脂",
  shape: "塑形",
  endurance: "提升体能",
};

export type EquipmentAccess = "gym" | "home-basic" | "bodyweight";

export const EQUIPMENT_LABELS: Record<EquipmentAccess, string> = {
  gym: "健身房 · 器械齐全",
  "home-basic": "居家 · 哑铃弹力带",
  bodyweight: "仅自重",
};

export interface CycleSettings {
  /** 最近一次月经开始日 */
  lastPeriodStart: ISODate;
  /** 平均周期长度（天） */
  avgCycleLength: number;
  /** 经期长度（天） */
  periodLength: number;
  /** 周期是否规律。不规律时预测置信度降低、区间放宽。 */
  regular: boolean;
  /** 是否参与追踪。用户可以只用训练功能。 */
  trackCycle: boolean;
}

export interface Profile {
  nickname?: string;
  cycle: CycleSettings;
  /** 每周计划训练次数（力量 + 有氧总和） */
  sessionsPerWeek: number;
  /** 每周力量训练目标次数 */
  weeklyStrengthGoal: number;
  /** 每周有氧训练目标次数 */
  weeklyCardioGoal: number;
  split: SplitPlan;
  /** 下一次力量训练应该轮到的槽位（初始设置时选择） */
  nextSlot: SplitSlot;
  cardioTypes: CardioType[];
  goals: TrainingGoal[];
  /** 一周里哪几天能练，0=周日 … 6=周六 */
  availableWeekdays: number[];
  equipment: EquipmentAccess;
  /** 旧伤 / 需要规避的动作，自由文本 */
  injuries: string;
  createdAt: string;
  onboardedAt?: string;
}

/* --------------------------------- 生理周期 -------------------------------- */

export interface PeriodLog {
  id: string;
  start: ISODate;
  /** 未结束时为 undefined */
  end?: ISODate;
  /** 1=轻 2=中 3=重 */
  flow?: 1 | 2 | 3;
  symptoms?: string[];
  note?: string;
}

export type PhaseKey = "menstrual" | "follicular" | "ovulation" | "luteal";

export const PHASE_LABELS: Record<PhaseKey, string> = {
  menstrual: "经期",
  follicular: "卵泡期",
  ovulation: "排卵期附近",
  luteal: "黄体期",
};

/* --------------------------------- 训练计划 -------------------------------- */

export type SessionKind = "strength" | "cardio" | "rest";

export type SessionStatus = "planned" | "done" | "skipped";

export interface PlannedSession {
  id: string;
  date: ISODate;
  kind: SessionKind;
  /** kind === 'strength' 时有效 */
  slot?: SplitSlot;
  /** kind === 'cardio' 时有效 */
  cardioType?: CardioType;
  status: SessionStatus;
  /** 由智能排期生成，还是用户手动放的 */
  source: "auto" | "manual";
  note?: string;
}

/* --------------------------------- 训练记录 -------------------------------- */

export interface SetEntry {
  id: string;
  weight?: number; // kg
  reps?: number;
  /** Rate of Perceived Exertion, 6–10 */
  rpe?: number;
  restSec?: number;
  toFailure?: boolean;
}

export interface ExerciseEntry {
  id: string;
  name: string;
  sets: SetEntry[];
  note?: string;
}

/** 训练后的一句话体感标签 */
export type FeelTag =
  | "on-fire"
  | "steady"
  | "tired"
  | "off-power"
  | "period-discomfort"
  | "breakthrough";

export const FEEL_TAG_LABELS: Record<FeelTag, string> = {
  "on-fire": "状态在线",
  steady: "平稳完成",
  tired: "有点疲惫",
  "off-power": "发力不顺",
  "period-discomfort": "经期不适",
  breakthrough: "突破自己",
};

export interface StrengthLog {
  id: string;
  type: "strength";
  date: ISODate;
  slot: SplitSlot;
  /** 冗余保存当时的槽位名，避免用户改分化方案后历史记录看不懂 */
  slotLabel: string;
  durationMin?: number;
  exercises: ExerciseEntry[];
  feelTags: FeelTag[];
  /** 一句话复盘 / 改进备忘 */
  note?: string;
  /** 关联的计划条目 */
  sessionId?: string;
  createdAt: string;
}

export interface CardioLog {
  id: string;
  type: "cardio";
  date: ISODate;
  cardioType: CardioType;
  durationMin: number;
  distanceKm?: number;
  /** 秒 / 公里 */
  paceSecPerKm?: number;
  avgHr?: number;
  maxHr?: number;
  calories?: number;
  /** 主观强度 1–10 */
  rpe?: number;
  feelTags: FeelTag[];
  note?: string;
  sessionId?: string;
  createdAt: string;
}

export type WorkoutLog = StrengthLog | CardioLog;

/* --------------------------------- 状态评估 -------------------------------- */

/** 训练前的轻量自评，1–5 分。 */
export interface Readiness {
  date: ISODate;
  energy: number;
  sleep: number;
  soreness: number; // 越高越酸痛
  periodDiscomfort: number; // 越高越不适
  motivation: number;
  createdAt: string;
}

export const READINESS_FIELDS = [
  { key: "energy", label: "精力", low: "很低", high: "充沛", invert: false },
  { key: "sleep", label: "睡眠", low: "很差", high: "很好", invert: false },
  { key: "soreness", label: "肌肉酸痛", low: "没有", high: "很痛", invert: true },
  {
    key: "periodDiscomfort",
    label: "经期不适",
    low: "没有",
    high: "明显",
    invert: true,
  },
  {
    key: "motivation",
    label: "训练意愿",
    low: "不太想",
    high: "很想练",
    invert: false,
  },
] as const;

export type ReadinessField = (typeof READINESS_FIELDS)[number]["key"];

/* --------------------------------- 应用状态 -------------------------------- */

export interface AppData {
  version: number;
  profile: Profile | null;
  periods: PeriodLog[];
  sessions: PlannedSession[];
  logs: WorkoutLog[];
  readiness: Readiness[];
  /** 力量训练模板：模板名 -> 动作骨架 */
  templates: WorkoutTemplate[];
  theme: "light" | "dark" | "system";
  /** 是否发送不含健康与训练内容的第一方匿名使用统计。 */
  analyticsEnabled: boolean;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  slot: SplitSlot;
  exercises: { name: string; sets: number }[];
  createdAt: string;
}

export const SCHEMA_VERSION = 3;

export const EMPTY_DATA: AppData = {
  version: SCHEMA_VERSION,
  profile: null,
  periods: [],
  sessions: [],
  logs: [],
  readiness: [],
  templates: [],
  theme: "system",
  analyticsEnabled: true,
};
