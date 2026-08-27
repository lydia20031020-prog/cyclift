/**
 * 核心算法的冒烟测试。用 tsx 直接跑，不引入测试框架。
 * 验证的是最容易出错的几处：日期时区、周期预测、排期约束、顺延。
 */
import assert from "node:assert";
import {
  addDays,
  diffDays,
  toISO,
  fromISO,
  weekStart,
  calendarGrid,
} from "../src/lib/date";
import { computeCycleStatus, phaseForDay, predictedPeriods } from "../src/lib/cycle";
import {
  buildSchedule,
  deferSession,
  monthProgress,
  weekProgress,
  nextSlotAfter,
  resolveNextSlot,
  resyncSlots,
  findConflicts,
} from "../src/lib/schedule";
import { buildSuggestion, readinessScore } from "../src/lib/suggest";
import { migrateData } from "../src/lib/storage";
import {
  SCHEMA_VERSION,
  SPLIT_PRESETS,
  type PlannedSession,
  type Profile,
} from "../src/lib/types";

let pass = 0;
function check(name: string, fn: () => void) {
  fn();
  pass++;
  console.log(`  ok  ${name}`);
}

/* ---------------------------------- 日期 ---------------------------------- */
console.log("\n日期工具");

check("toISO/fromISO 往返不跨时区偏移", () => {
  const s = "2026-03-01";
  assert.equal(toISO(fromISO(s)), s);
});

check("addDays 跨月正确", () => {
  assert.equal(addDays("2026-01-31", 1), "2026-02-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
});

check("addDays 跨闰年 2 月", () => {
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2028-02-29", 1), "2028-03-01");
});

check("diffDays 跨夏令时边界仍是整数天", () => {
  // 美区 DST 切换日；用本地零点解析不会得到 0.96 天
  assert.equal(diffDays("2026-03-09", "2026-03-08"), 1);
  assert.equal(diffDays("2026-11-02", "2026-11-01"), 1);
});

check("weekStart 以周一为起点", () => {
  assert.equal(weekStart("2026-08-14"), "2026-08-10"); // 周五 -> 周一
  assert.equal(weekStart("2026-08-16"), "2026-08-10"); // 周日 -> 上周一
});

check("calendarGrid 返回整周数", () => {
  const g = calendarGrid("2026-08-14");
  assert.equal(g.length % 7, 0);
  assert.ok(g.includes("2026-08-01") && g.includes("2026-08-31"));
});

/* ---------------------------------- 周期 ---------------------------------- */
console.log("\n周期预测");

const baseCycle = {
  lastPeriodStart: "2026-08-01",
  avgCycleLength: 28,
  periodLength: 5,
  regular: true,
  trackCycle: true,
};

check("周期第 N 天从 1 开始", () => {
  const s = computeCycleStatus([], baseCycle, "2026-08-01");
  assert.equal(s.dayOfCycle, 1);
  assert.equal(s.inPeriod, true);
});

check("经期结束后不再算作经期", () => {
  const s = computeCycleStatus([], baseCycle, "2026-08-06");
  assert.equal(s.inPeriod, false);
});

check("下次经期 = 起点 + 周期长度", () => {
  const s = computeCycleStatus([], baseCycle, "2026-08-10");
  assert.equal(s.nextPeriodStart, "2026-08-29");
});

check("漏记多个周期时锚点自动前推，不会出现巨大 dayOfCycle", () => {
  const s = computeCycleStatus([], baseCycle, "2026-12-01");
  assert.ok(s.dayOfCycle >= 1 && s.dayOfCycle <= 28, `got ${s.dayOfCycle}`);
});

check("有历史记录时用实测间隔覆盖设置值", () => {
  const periods = [
    { id: "1", start: "2026-05-04" },
    { id: "2", start: "2026-06-03" }, // 30
    { id: "3", start: "2026-07-03" }, // 30
    { id: "4", start: "2026-08-02" }, // 30
  ];
  const s = computeCycleStatus(periods, baseCycle, "2026-08-10");
  assert.equal(s.cycleLength, 30);
  assert.equal(s.confidence, "high");
  assert.ok(s.basis.includes("30"));
});

check("波动大时置信度降低且区间放宽", () => {
  const periods = [
    { id: "1", start: "2026-05-01" },
    { id: "2", start: "2026-05-22" }, // 21
    { id: "3", start: "2026-07-01" }, // 40
    { id: "4", start: "2026-08-02" }, // 32
  ];
  const s = computeCycleStatus(periods, baseCycle, "2026-08-10");
  assert.equal(s.confidence, "low");
  assert.ok(diffDays(s.nextPeriodRange[1], s.nextPeriodRange[0]) === 8);
});

check("异常间隔被过滤，不污染平均值", () => {
  const periods = [
    { id: "1", start: "2026-01-01" },
    { id: "2", start: "2026-07-01" }, // 181 天，明显是漏记，应被忽略
    { id: "3", start: "2026-07-29" }, // 28
  ];
  const s = computeCycleStatus(periods, baseCycle, "2026-08-05");
  assert.equal(s.cycleLength, 28);
});

check("阶段划分从周期末尾倒推排卵", () => {
  assert.equal(phaseForDay(3, 28, 5), "menstrual");
  assert.equal(phaseForDay(9, 28, 5), "follicular");
  assert.equal(phaseForDay(14, 28, 5), "ovulation");
  assert.equal(phaseForDay(22, 28, 5), "luteal");
  // 35 天周期时排卵推后，第 14 天还在卵泡期
  assert.equal(phaseForDay(14, 35, 5), "follicular");
  assert.equal(phaseForDay(21, 35, 5), "ovulation");
});

check("预测经期不与已记录区间重叠", () => {
  const periods = [{ id: "1", start: "2026-08-29", end: "2026-09-02" }];
  const preds = predictedPeriods(periods, baseCycle, "2026-08-01", "2026-09-30");
  assert.ok(!preds.some((p) => p.start === "2026-08-29"));
});

/* ---------------------------------- 排期 ---------------------------------- */
console.log("\n智能排期");

const profile: Profile = {
  cycle: baseCycle,
  sessionsPerWeek: 4,
  weeklyStrengthGoal: 3,
  weeklyCardioGoal: 1,
  split: { preset: "push-pull-legs", ...SPLIT_PRESETS["push-pull-legs"] },
  nextSlot: "A",
  cardioTypes: ["run", "swim"],
  goals: ["shape"],
  availableWeekdays: [1, 2, 3, 4, 5, 6, 0], // 每天都能练，方便测约束
  equipment: "gym",
  injuries: "",
  createdAt: "2026-08-01T00:00:00Z",
};

check("轮次按 A→B→C 循环", () => {
  assert.equal(nextSlotAfter("A"), "B");
  assert.equal(nextSlotAfter("C"), "A");
});

check("力量训练之间至少隔一天", () => {
  const { sessions } = buildSchedule({
    from: "2026-09-01",
    to: "2026-09-30",
    profile,
    existing: [],
  });
  const strength = sessions.filter((s) => s.kind === "strength").map((s) => s.date);
  for (let i = 1; i < strength.length; i++) {
    assert.ok(
      diffDays(strength[i], strength[i - 1]) >= 2,
      `${strength[i - 1]} 与 ${strength[i]} 连续`,
    );
  }
});

check("排期只落在可训练日", () => {
  const p = { ...profile, availableWeekdays: [1, 3, 5] };
  const { sessions } = buildSchedule({
    from: "2026-09-01",
    to: "2026-09-30",
    profile: p,
    existing: [],
  });
  for (const s of sessions) {
    assert.ok([1, 3, 5].includes(fromISO(s.date).getDay()), `${s.date} 不该被排`);
  }
});

check("腿日附近避开腿部主导的有氧", () => {
  const { sessions } = buildSchedule({
    from: "2026-09-01",
    to: "2026-09-30",
    profile,
    existing: [],
  });
  const byDate = new Map(sessions.map((s) => [s.date, s]));
  for (const s of sessions) {
    if (s.kind !== "cardio" || s.cardioType !== "run") continue;
    for (const off of [-1, 0, 1]) {
      const near = byDate.get(addDays(s.date, off));
      if (near?.kind === "strength" && near.slot === "C") {
        assert.fail(`${s.date} 的跑步紧挨腿日 ${near.date}`);
      }
    }
  }
});

check("重排保留已完成、已跳过和手动条目", () => {
  const existing: PlannedSession[] = [
    { id: "done", date: "2026-09-02", kind: "strength", slot: "A", status: "done", source: "auto" },
    { id: "skip", date: "2026-09-03", kind: "cardio", cardioType: "run", status: "skipped", source: "auto" },
    { id: "manual", date: "2026-09-05", kind: "strength", slot: "B", status: "planned", source: "manual" },
    { id: "auto", date: "2026-09-06", kind: "cardio", cardioType: "run", status: "planned", source: "auto" },
  ];
  const { sessions } = buildSchedule({
    from: "2026-09-01",
    to: "2026-09-30",
    profile,
    existing,
  });
  const ids = new Set(sessions.map((s) => s.id));
  assert.ok(ids.has("done") && ids.has("skip") && ids.has("manual"));
  assert.ok(!ids.has("auto"), "旧的自动条目应被重排掉");
});

check("重排不动过去的日期", () => {
  const existing: PlannedSession[] = [
    { id: "past", date: "2026-08-20", kind: "strength", slot: "A", status: "planned", source: "auto" },
  ];
  const { sessions } = buildSchedule({
    from: "2026-09-01",
    to: "2026-09-30",
    profile,
    existing,
  });
  assert.ok(sessions.some((s) => s.id === "past" && s.date === "2026-08-20"));
});

check("漏练后轮次从实际完成的最后一组接着推，不重置", () => {
  const sessions: PlannedSession[] = [
    { id: "1", date: "2026-09-01", kind: "strength", slot: "A", status: "done", source: "auto" },
    { id: "2", date: "2026-09-03", kind: "strength", slot: "B", status: "done", source: "auto" },
    { id: "3", date: "2026-09-05", kind: "strength", slot: "C", status: "skipped", source: "auto" },
  ];
  // 完成到 B，跳过了 C，下一次仍应是 C
  assert.equal(resolveNextSlot(sessions, profile, "2026-09-08"), "C");
});

check("顺延移到之后最近的空闲可训练日", () => {
  const p = { ...profile, availableWeekdays: [1, 3, 5] };
  const sessions: PlannedSession[] = [
    { id: "x", date: "2026-09-02", kind: "strength", slot: "A", status: "planned", source: "auto" }, // 周三
    { id: "y", date: "2026-09-04", kind: "cardio", cardioType: "run", status: "planned", source: "auto" }, // 周五被占
  ];
  const moved = deferSession(sessions, "x", p);
  const x = moved.find((s) => s.id === "x")!;
  assert.equal(x.date, "2026-09-07", `顺延到了 ${x.date}`); // 跳过被占的周五，落到下周一
});

check("顺延不改变槽位", () => {
  const sessions: PlannedSession[] = [
    { id: "x", date: "2026-09-02", kind: "strength", slot: "C", status: "planned", source: "auto" },
  ];
  const moved = deferSession(sessions, "x", profile);
  assert.equal(moved.find((s) => s.id === "x")!.slot, "C");
});

check("冲突检测能识别连续同肌群", () => {
  const sessions: PlannedSession[] = [
    { id: "1", date: "2026-09-01", kind: "strength", slot: "C", status: "planned", source: "manual" },
    { id: "2", date: "2026-09-02", kind: "strength", slot: "C", status: "planned", source: "manual" },
  ];
  const c = findConflicts(sessions, profile.split);
  assert.equal(c.length, 1);
  assert.equal(c[0].date, "2026-09-02");
});

check("月度进度把已排未做的算进预计值", () => {
  const sessions: PlannedSession[] = [
    { id: "1", date: "2026-08-03", kind: "strength", slot: "A", status: "done", source: "auto" },
    { id: "2", date: "2026-08-31", kind: "strength", slot: "B", status: "planned", source: "auto" },
  ];
  const p = monthProgress(sessions, profile, "2026-08-14");
  assert.equal(p.strengthDone, 1);
  assert.equal(p.strengthProjected, 2);
  assert.equal(p.strengthGoal, 13); // 3 次/周按 31 天折算
  assert.equal(p.strengthGap, 11);
});

check("周进度直接使用每周目标", () => {
  const sessions: PlannedSession[] = [
    { id: "1", date: "2026-08-24", kind: "strength", slot: "A", status: "done", source: "auto" },
    { id: "2", date: "2026-08-25", kind: "cardio", status: "done", source: "auto" },
  ];
  const p = weekProgress(sessions, profile, "2026-08-27");
  assert.equal(p.strengthGoal, 3);
  assert.equal(p.cardioGoal, 1);
  assert.equal(p.strengthDone, 1);
  assert.equal(p.cardioDone, 1);
});

check("v1 月度目标自动迁移为每周目标", () => {
  const oldProfile = {
    ...profile,
    weeklyStrengthGoal: undefined,
    weeklyCardioGoal: undefined,
    monthlyStrengthGoal: 12,
    monthlyCardioGoal: 6,
  } as unknown as Profile;
  const migrated = migrateData({ version: 1, profile: oldProfile });
  assert.equal(migrated.version, SCHEMA_VERSION);
  assert.equal(migrated.profile?.weeklyStrengthGoal, 3);
  assert.equal(migrated.profile?.weeklyCardioGoal, 1);
  assert.equal(migrated.profile?.sessionsPerWeek, 4);
});

check("补记一次力量训练后，未来轮次跟着往后推", () => {
  // 8/14 临时练了推(A)，8/15 原本也排的 A —— 应被推成 B
  const sessions: PlannedSession[] = [
    { id: "today", date: "2026-08-14", kind: "strength", slot: "A", status: "done", source: "manual" },
    { id: "f1", date: "2026-08-15", kind: "strength", slot: "A", status: "planned", source: "auto" },
    { id: "f2", date: "2026-08-17", kind: "strength", slot: "B", status: "planned", source: "auto" },
    { id: "f3", date: "2026-08-20", kind: "strength", slot: "C", status: "planned", source: "auto" },
  ];
  const out = resyncSlots(sessions, profile, "2026-08-14");
  assert.equal(out.find((s) => s.id === "f1")!.slot, "B");
  assert.equal(out.find((s) => s.id === "f2")!.slot, "C");
  assert.equal(out.find((s) => s.id === "f3")!.slot, "A");
});

check("resyncSlots 不动日期、不动有氧、不动过去", () => {
  const sessions: PlannedSession[] = [
    { id: "past", date: "2026-08-10", kind: "strength", slot: "A", status: "planned", source: "auto" },
    { id: "done", date: "2026-08-14", kind: "strength", slot: "B", status: "done", source: "auto" },
    { id: "cardio", date: "2026-08-16", kind: "cardio", cardioType: "run", status: "planned", source: "auto" },
    { id: "f1", date: "2026-08-18", kind: "strength", slot: "A", status: "planned", source: "auto" },
  ];
  const out = resyncSlots(sessions, profile, "2026-08-14");
  assert.equal(out.find((s) => s.id === "past")!.slot, "A", "过去的不该动");
  assert.equal(out.find((s) => s.id === "cardio")!.cardioType, "run");
  assert.equal(out.find((s) => s.id === "f1")!.slot, "C", "B 之后应是 C");
  for (const s of out) {
    assert.equal(s.date, sessions.find((x) => x.id === s.id)!.date, "日期不该变");
  }
});

check("连续补记两次，轮次不重复", () => {
  let sessions: PlannedSession[] = [
    { id: "f1", date: "2026-08-15", kind: "strength", slot: "A", status: "planned", source: "auto" },
    { id: "f2", date: "2026-08-17", kind: "strength", slot: "B", status: "planned", source: "auto" },
  ];
  sessions = resyncSlots(
    [...sessions, { id: "d1", date: "2026-08-14", kind: "strength", slot: "A", status: "done", source: "manual" }],
    profile,
    "2026-08-14",
  );
  sessions = resyncSlots(
    [...sessions, { id: "d2", date: "2026-08-14", kind: "strength", slot: "B", status: "done", source: "manual" }],
    profile,
    "2026-08-14",
  );
  const future = sessions
    .filter((s) => s.status === "planned")
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((s) => s.slot);
  assert.deepEqual(future, ["C", "A"]);
});

/* ---------------------------------- 建议 ---------------------------------- */
console.log("\n今日建议");

const mkReadiness = (o: Partial<Record<string, number>>) => ({
  date: "2026-08-14",
  energy: 3,
  sleep: 3,
  soreness: 2,
  periodDiscomfort: 1,
  motivation: 3,
  createdAt: "2026-08-14T08:00:00Z",
  ...o,
});

check("状态好 -> 按计划", () => {
  const r = mkReadiness({ energy: 5, sleep: 5, motivation: 5, soreness: 1, periodDiscomfort: 1 });
  const s = buildSuggestion(
    { profile, periods: [], sessions: [], readiness: r },
    "2026-08-14",
  );
  assert.equal(s.recommended, "as-planned");
  assert.ok(s.score! > 80);
});

check("状态差 -> 恢复", () => {
  const r = mkReadiness({ energy: 1, sleep: 1, motivation: 1, soreness: 5, periodDiscomfort: 5 });
  const s = buildSuggestion(
    { profile, periods: [], sessions: [], readiness: r },
    "2026-08-14",
  );
  assert.equal(s.recommended, "recover");
});

check("单项极端不适可单独触发降级", () => {
  const r = mkReadiness({ energy: 5, sleep: 5, motivation: 5, periodDiscomfort: 5 });
  const s = buildSuggestion(
    { profile, periods: [], sessions: [], readiness: r },
    "2026-08-14",
  );
  assert.notEqual(s.recommended, "as-planned");
});

check("经期本身不导致降级 —— 无不适时仍按计划", () => {
  // 8/14 在 8/12 起的经期内
  const periods = [{ id: "p", start: "2026-08-12", end: "2026-08-16" }];
  const r = mkReadiness({ energy: 5, sleep: 5, motivation: 5, soreness: 1, periodDiscomfort: 1 });
  const s = buildSuggestion(
    { profile, periods, sessions: [], readiness: r },
    "2026-08-14",
  );
  assert.equal(s.cycle.inPeriod, true);
  assert.equal(s.recommended, "as-planned", "经期不该成为禁止训练的理由");
  assert.ok(s.reasons.some((x) => x.includes("由你决定")));
});

check("腿日 + 明显酸痛至少降量", () => {
  const sessions: PlannedSession[] = [
    { id: "1", date: "2026-08-14", kind: "strength", slot: "C", status: "planned", source: "auto" },
  ];
  const r = mkReadiness({ energy: 4, sleep: 4, motivation: 4, soreness: 4 });
  const s = buildSuggestion({ profile, periods: [], sessions, readiness: r }, "2026-08-14");
  assert.notEqual(s.recommended, "as-planned");
  assert.ok(s.reasons.some((x) => x.includes("腿")));
});

check("永远给三个方案，且恰有一个被标为推荐", () => {
  const s = buildSuggestion(
    { profile, periods: [], sessions: [], readiness: mkReadiness({}) },
    "2026-08-14",
  );
  assert.equal(s.options.length, 3);
  assert.equal(s.options.filter((o) => o.recommended).length, 1);
});

check("没填评估时也能给建议，并说明原因", () => {
  const s = buildSuggestion(
    { profile, periods: [], sessions: [], readiness: null },
    "2026-08-14",
  );
  assert.equal(s.score, null);
  assert.equal(s.recommended, "as-planned");
  assert.ok(s.reasons.some((x) => x.includes("还没填")));
});

check("readinessScore 单调：状态越好分越高", () => {
  const low = readinessScore(mkReadiness({ energy: 1, sleep: 1, motivation: 1, soreness: 5, periodDiscomfort: 5 }));
  const mid = readinessScore(mkReadiness({}));
  const high = readinessScore(mkReadiness({ energy: 5, sleep: 5, motivation: 5, soreness: 1, periodDiscomfort: 1 }));
  assert.ok(low < mid && mid < high, `${low} < ${mid} < ${high}`);
  assert.ok(low >= 0 && high <= 100);
});

console.log(`\n全部 ${pass} 项通过\n`);
