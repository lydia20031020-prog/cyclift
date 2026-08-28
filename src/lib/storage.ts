/**
 * 本地存储层。
 *
 * 健康与训练数据只写 localStorage；匿名使用统计由独立模块处理。
 * 读写都包在 try/catch 里：隐私模式下 localStorage 可能直接抛异常，
 * 那种情况下应用应该降级成「本次会话可用、退出即丢」，而不是白屏。
 */

import {
  EMPTY_DATA,
  SCHEMA_VERSION,
  type AppData,
  type Profile,
} from "./types";

const KEY = "cyclift.data.v1";

export function loadData(): AppData {
  if (typeof window === "undefined") return EMPTY_DATA;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY_DATA;
    const parsed = JSON.parse(raw) as Partial<AppData>;
    return migrateData(parsed);
  } catch {
    return EMPTY_DATA;
  }
}

export function saveData(data: AppData): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    // 配额满或隐私模式。调用方据此提示用户。
    return false;
  }
}

type LegacyProfile = Omit<Profile, "weeklyStrengthGoal" | "weeklyCardioGoal"> & {
  weeklyStrengthGoal?: number;
  weeklyCardioGoal?: number;
  monthlyStrengthGoal?: number;
  monthlyCardioGoal?: number;
};

function weeklyGoal(weekly: number | undefined, monthly: number | undefined): number {
  if (Number.isFinite(weekly)) return Math.max(0, Math.round(weekly!));
  if (Number.isFinite(monthly)) return Math.max(0, Math.round(monthly! / 4.3));
  return 0;
}

/** 补齐新字段，并把 v1 的月度目标换算成每周目标。 */
export function migrateData(data: Partial<AppData>): AppData {
  const legacy = data.profile as LegacyProfile | null | undefined;
  let profile: Profile | null = null;

  if (legacy) {
    const {
      monthlyStrengthGoal,
      monthlyCardioGoal,
      weeklyStrengthGoal: storedWeeklyStrength,
      weeklyCardioGoal: storedWeeklyCardio,
      ...rest
    } = legacy;
    const weeklyStrengthGoal = weeklyGoal(storedWeeklyStrength, monthlyStrengthGoal);
    const weeklyCardioGoal = weeklyGoal(storedWeeklyCardio, monthlyCardioGoal);
    profile = {
      ...rest,
      sessionsPerWeek: weeklyStrengthGoal + weeklyCardioGoal,
      weeklyStrengthGoal,
      weeklyCardioGoal,
    };
  }

  return {
    ...EMPTY_DATA,
    ...data,
    version: SCHEMA_VERSION,
    profile,
    periods: data.periods ?? [],
    sessions: data.sessions ?? [],
    logs: data.logs ?? [],
    readiness: data.readiness ?? [],
    templates: data.templates ?? [],
    theme: data.theme ?? "system",
    analyticsEnabled:
      typeof data.analyticsEnabled === "boolean" ? data.analyticsEnabled : true,
  };
}

export function clearData(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* 无所谓，下次读也会失败并回落到空数据 */
  }
}

/** 导出为可读的 JSON 文件，用户可自行备份或迁移。 */
export function exportData(data: AppData): void {
  const payload = {
    app: "循力 CycLift",
    exportedAt: new Date().toISOString(),
    ...data,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `cyclift-backup-${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importData(file: File): Promise<AppData> {
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("文件格式不正确");
  }
  return migrateData(parsed as Partial<AppData>);
}

/** 粗略估算占用空间，展示在隐私页让用户心里有数。 */
export function storageFootprint(data: AppData): string {
  try {
    const kb = new Blob([JSON.stringify(data)]).size / 1024;
    return kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(2)} MB`;
  } catch {
    return "—";
  }
}
