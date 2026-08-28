"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Card,
  CardHeader,
  Chip,
  cn,
  Divider,
  Dot,
  Pill,
  ProgressBar,
  Sheet,
  Stat,
} from "@/components/ui";
import { uid, useStore } from "@/lib/store";
import {
  addDays,
  addMonths,
  calendarGrid,
  formatCN,
  formatMonthCN,
  monthEnd,
  monthKey,
  relativeCN,
  today,
  weekday,
  WEEKDAY_LABELS,
} from "@/lib/date";
import { phaseOn, predictedPeriods } from "@/lib/cycle";
import {
  buildSchedule,
  findConflicts,
  monthProgress,
  nextSlotAfter,
  resyncSlots,
} from "@/lib/schedule";
import { sessionShortLabel } from "@/lib/suggest";
import {
  CARDIO_LABELS,
  type CardioType,
  type ISODate,
  type PlannedSession,
  type SplitSlot,
} from "@/lib/types";
import { QuickLogSheet } from "@/components/quick-log";

export default function CalendarPage() {
  const { data, dispatch, track } = useStore();
  const profile = data.profile!;
  const now = today();

  const [anchor, setAnchor] = useState<ISODate>(now);
  const [selected, setSelected] = useState<ISODate | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  const grid = useMemo(() => calendarGrid(anchor), [anchor]);
  const curMonth = monthKey(anchor);

  const sessionsByDate = useMemo(() => {
    const m = new Map<ISODate, PlannedSession[]>();
    for (const s of data.sessions) {
      const arr = m.get(s.date) ?? [];
      arr.push(s);
      m.set(s.date, arr);
    }
    return m;
  }, [data.sessions]);

  const periodDays = useMemo(() => {
    if (!profile.cycle.trackCycle) return new Map<ISODate, "logged" | "predicted">();
    const m = new Map<ISODate, "logged" | "predicted">();
    const from = grid[0];
    const to = grid[grid.length - 1];

    for (const p of data.periods) {
      const end = p.end ?? p.start;
      for (let d = p.start; d <= end; d = addDays(d, 1)) m.set(d, "logged");
    }
    for (const p of predictedPeriods(data.periods, profile.cycle, from, to)) {
      for (let d = p.start; d <= p.end; d = addDays(d, 1)) {
        if (!m.has(d)) m.set(d, "predicted");
      }
    }
    return m;
  }, [data.periods, profile.cycle, grid]);

  const progress = useMemo(
    () => monthProgress(data.sessions, profile, anchor),
    [data.sessions, profile, anchor],
  );

  const conflicts = useMemo(
    () =>
      findConflicts(data.sessions, profile.split).filter((c) =>
        c.date.startsWith(curMonth),
      ),
    [data.sessions, profile.split, curMonth],
  );

  function regenerate() {
    const { sessions } = buildSchedule({
      from: now,
      to: lastOfNextMonth(anchor),
      profile,
      existing: data.sessions,
    });
    dispatch({ type: "setSessions", sessions });
    track("schedule_generated");
  }

  function moveSession(id: string, to: ISODate) {
    const s = data.sessions.find((x) => x.id === id);
    if (!s || s.date === to) return;
    // 拖动过的条目改成手动，避免下次自动重排把它冲掉
    dispatch({
      type: "upsertSession",
      session: { ...s, date: to, source: "manual" },
    });
  }

  return (
    <div className="mx-auto w-full max-w-[620px] px-4 pt-5 md:max-w-none md:px-0 md:pt-0">
      {/* 月份导航 */}
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <IconBtn label="上个月" onClick={() => setAnchor(addMonths(anchor, -1))}>
            <path d="M10 3.5 5.5 8l4.5 4.5" />
          </IconBtn>
          <h1 className="min-w-[110px] text-center text-[16px] font-semibold tracking-tight">
            {formatMonthCN(anchor)}
          </h1>
          <IconBtn label="下个月" onClick={() => setAnchor(addMonths(anchor, 1))}>
            <path d="M6 3.5 10.5 8 6 12.5" />
          </IconBtn>
        </div>
        <div className="flex gap-2">
          {monthKey(anchor) !== monthKey(now) ? (
            <Button size="sm" onClick={() => setAnchor(now)}>
              回到本月
            </Button>
          ) : null}
          <Button size="sm" variant="primary" onClick={regenerate}>
            智能排期
          </Button>
        </div>
      </div>

      {/* 日历网格 */}
      <Card className="mb-3 overflow-hidden">
        <div className="grid grid-cols-7 border-b border-line bg-surface-2/50">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <div
              key={d}
              className="py-2 text-center text-[11.5px] font-medium text-fg-subtle"
            >
              {WEEKDAY_LABELS[d]}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {grid.map((date) => {
            const inMonth = date.startsWith(curMonth);
            const isToday = date === now;
            const items = sessionsByDate.get(date) ?? [];
            const period = periodDays.get(date);
            const available = profile.availableWeekdays.includes(weekday(date));

            return (
              <button
                key={date}
                type="button"
                onClick={() => setSelected(date)}
                onDragOver={(e) => {
                  if (dragging) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragging) moveSession(dragging, date);
                  setDragging(null);
                }}
                className={cn(
                  "relative min-h-[68px] border-b border-r border-line p-1 text-left transition-colors sm:min-h-[82px]",
                  "last-of-type:border-r-0 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-brand",
                  !inMonth && "opacity-35",
                  !available && inMonth && "bg-surface-2/40",
                  "hover:bg-surface-2",
                  dragging && "hover:bg-brand-soft",
                )}
              >
                {/* 经期底色 */}
                {period ? (
                  <span
                    className={cn(
                      "pointer-events-none absolute inset-x-0 top-0 h-[3px]",
                      period === "logged"
                        ? "bg-cycle"
                        : "bg-[repeating-linear-gradient(90deg,var(--cycle)_0_4px,transparent_4px_8px)]",
                    )}
                  />
                ) : null}

                <div className="flex items-center gap-1">
                  <span
                    className={cn(
                      "tnum grid size-[21px] place-items-center rounded-full text-[12px] font-medium",
                      isToday
                        ? "bg-fg font-semibold text-bg"
                        : period
                          ? "text-cycle"
                          : "text-fg-muted",
                    )}
                  >
                    {Number(date.slice(-2))}
                  </span>
                </div>

                <div className="mt-0.5 space-y-[3px]">
                  {items.slice(0, 2).map((s) => (
                    <div
                      key={s.id}
                      draggable={s.status === "planned"}
                      onDragStart={() => setDragging(s.id)}
                      onDragEnd={() => setDragging(null)}
                      className={cn(
                        "truncate rounded-[5px] px-1 py-[2px] text-[10.5px] font-medium leading-tight",
                        s.status === "done" && "line-through opacity-55",
                        s.status === "skipped" && "opacity-40 line-through",
                        s.kind === "strength"
                          ? "bg-brand-soft text-brand"
                          : s.kind === "cardio"
                            ? "bg-cardio-soft text-cardio"
                            : "bg-rest-soft text-rest",
                      )}
                    >
                      {sessionShortLabel(s, profile)}
                    </div>
                  ))}
                  {items.length > 2 ? (
                    <div className="px-1 text-[10px] text-fg-subtle">
                      +{items.length - 2}
                    </div>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>

        {/* 图例 */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line px-3 py-2.5 text-[11.5px] text-fg-subtle">
          <span className="flex items-center gap-1.5">
            <Dot tone="brand" />
            力量
          </span>
          <span className="flex items-center gap-1.5">
            <Dot tone="cardio" />
            有氧
          </span>
          {profile.cycle.trackCycle ? (
            <>
              <span className="flex items-center gap-1.5">
                <span className="h-[3px] w-4 rounded-full bg-cycle" />
                已记录经期
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-[3px] w-4 rounded-full bg-[repeating-linear-gradient(90deg,var(--cycle)_0_3px,transparent_3px_6px)]" />
                预测经期
              </span>
            </>
          ) : null}
          <span className="ml-auto hidden sm:inline">长按训练块可拖到其他日期</span>
        </div>
      </Card>

      {/* 本月总览 */}
      <Card className="mb-3">
        <CardHeader
          title="本月安排"
          subtitle={`每周目标折算为本月 ${progress.strengthGoal + progress.cardioGoal} 次，已安排 ${progress.strengthProjected + progress.cardioProjected} 次`}
        />
        <div className="space-y-4 px-4 pb-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <span className="text-[12.5px] font-medium">力量</span>
                <span className="tnum text-[12.5px] text-fg-muted">
                  {progress.strengthDone}/{progress.strengthGoal}
                </span>
              </div>
              <ProgressBar
                value={progress.strengthDone}
                max={progress.strengthGoal}
                projected={progress.strengthProjected}
                tone="brand"
              />
            </div>
            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <span className="text-[12.5px] font-medium">有氧</span>
                <span className="tnum text-[12.5px] text-fg-muted">
                  {progress.cardioDone}/{progress.cardioGoal}
                </span>
              </div>
              <ProgressBar
                value={progress.cardioDone}
                max={progress.cardioGoal}
                projected={progress.cardioProjected}
                tone="cardio"
              />
            </div>
          </div>

          <Divider />

          <div className="grid grid-cols-3 gap-3">
            <Stat
              label="预计可完成力量"
              value={progress.strengthProjected}
              unit={`/ ${progress.strengthGoal}`}
              tone="brand"
            />
            <Stat
              label="还差"
              value={progress.strengthGap + progress.cardioGap}
              unit="次"
              hint={
                progress.strengthGap + progress.cardioGap === 0
                  ? "按现有安排能达成"
                  : "需要再排进日历"
              }
            />
            <Stat
              label="A / B / C"
              value={`${progress.slotBalance.A}·${progress.slotBalance.B}·${progress.slotBalance.C}`}
              hint="已完成分布"
            />
          </div>
        </div>
      </Card>

      {/* 冲突提示 */}
      {conflicts.length ? (
        <Card className="mb-3 border-brand-line">
          <CardHeader
            title="这些日期可能有冲突"
            subtitle="不是错误，只是提醒你留意恢复"
          />
          <ul className="px-4 pb-4">
            {conflicts.map((c) => (
              <li
                key={c.date}
                className="flex items-baseline gap-2 border-b border-line py-2 text-[13px] last:border-0"
              >
                <span className="tnum shrink-0 font-medium">{formatCN(c.date)}</span>
                <span className="text-fg-muted">{c.reason}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {selected ? (
        <DaySheet
          date={selected}
          onClose={() => setSelected(null)}
          sessions={sessionsByDate.get(selected) ?? []}
        />
      ) : null}
    </div>
  );
}

function lastOfNextMonth(anchor: ISODate): ISODate {
  return monthEnd(addMonths(anchor, 1));
}

function IconBtn({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="grid size-9 place-items-center rounded-[10px] text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
        <g stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          {children}
        </g>
      </svg>
    </button>
  );
}

/* --------------------------------- 日期详情 -------------------------------- */

function DaySheet({
  date,
  onClose,
  sessions,
}: {
  date: ISODate;
  onClose: () => void;
  sessions: PlannedSession[];
}) {
  const { data, dispatch } = useStore();
  const profile = data.profile!;
  const [logOpen, setLogOpen] = useState(false);
  const [logSession, setLogSession] = useState<PlannedSession | null>(null);

  const phase = profile.cycle.trackCycle
    ? phaseOn(date, data.periods, profile.cycle)
    : null;

  const logs = data.logs.filter((l) => l.date === date);
  const isPast = date < today();

  function addSession(kind: "strength" | "cardio", slot?: SplitSlot, cardioType?: CardioType) {
    // 手动加的力量训练用户已经指定了槽位，保持原样，不做重排
    dispatch({
      type: "upsertSession",
      session: {
        id: uid(),
        date,
        kind,
        slot,
        cardioType,
        status: "planned",
        source: "manual",
      },
    });
  }

  function setStatus(s: PlannedSession, status: PlannedSession["status"]) {
    const merged = data.sessions.map((x) =>
      x.id === s.id ? { ...x, status } : x,
    );
    // 完成或撤销一次力量训练都会改变轮次，后面的 A/B/C 要跟着重新推
    dispatch({
      type: "setSessions",
      sessions:
        s.kind === "strength" ? resyncSlots(merged, profile, date) : merged,
    });
  }

  // 下一个该练的槽位，作为「加力量训练」的默认值
  const suggestedSlot: SplitSlot = (() => {
    const done = data.sessions
      .filter((s) => s.kind === "strength" && s.status === "done" && s.date < date)
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    const last = done[done.length - 1];
    return last?.slot ? nextSlotAfter(last.slot) : profile.nextSlot;
  })();

  return (
    <>
      <Sheet open onClose={onClose} title={`${formatCN(date)} · ${relativeCN(date)}`}>
        <div className="space-y-5">
          {phase ? (
            <div className="flex items-center gap-2">
              <Pill tone="cycle">
                {phase.predicted ? "预测 · " : ""}
                {PHASE_TEXT[phase.phase]}
              </Pill>
              <span className="tnum text-[12.5px] text-fg-muted">
                周期第 {phase.dayOfCycle} 天
              </span>
            </div>
          ) : null}

          {/* 当天安排 */}
          <div>
            <div className="mb-2 text-[13px] font-medium">当天安排</div>
            {sessions.length === 0 ? (
              <p className="rounded-[11px] bg-surface-2 px-3 py-3 text-[13px] text-fg-subtle">
                这天没有安排。可以在下面添加，或者就当作休息日。
              </p>
            ) : (
              <ul className="space-y-2">
                {sessions.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-center gap-2.5 rounded-[11px] border border-line p-3"
                  >
                    <Pill tone={s.kind === "strength" ? "brand" : "cardio"}>
                      {s.kind === "strength" ? "力量" : "有氧"}
                    </Pill>
                    <div className="min-w-0 flex-1">
                      <div
                        className={cn(
                          "truncate text-[14px] font-medium",
                          s.status !== "planned" && "text-fg-muted line-through",
                        )}
                      >
                        {sessionShortLabel(s, profile)}
                      </div>
                      <div className="text-[11.5px] text-fg-subtle">
                        {s.status === "done"
                          ? "已完成"
                          : s.status === "skipped"
                            ? "已跳过"
                            : s.source === "auto"
                              ? "自动排期"
                              : "手动安排"}
                      </div>
                    </div>
                    {s.status === "planned" ? (
                      <div className="flex shrink-0 gap-1.5">
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => {
                            setLogSession(s);
                            setLogOpen(true);
                          }}
                        >
                          记录
                        </Button>
                        <Button size="sm" onClick={() => setStatus(s, "skipped")}>
                          跳过
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setStatus(s, "planned")}
                      >
                        撤销
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* 添加 */}
          <div>
            <div className="mb-2 text-[13px] font-medium">添加训练</div>
            <div className="flex flex-wrap gap-2">
              {(["A", "B", "C"] as SplitSlot[]).map((slot) => (
                <Chip
                  key={slot}
                  active={false}
                  onClick={() => addSession("strength", slot)}
                >
                  + {profile.split.slots[slot]}
                  {slot === suggestedSlot ? " ·轮到" : ""}
                </Chip>
              ))}
              {(profile.cardioTypes.length
                ? profile.cardioTypes
                : (["run"] as CardioType[])
              ).map((c) => (
                <Chip
                  key={c}
                  tone="cardio"
                  active={false}
                  onClick={() => addSession("cardio", undefined, c)}
                >
                  + {CARDIO_LABELS[c]}
                </Chip>
              ))}
            </div>
          </div>

          {/* 当天记录 */}
          {logs.length ? (
            <div>
              <div className="mb-2 text-[13px] font-medium">当天记录</div>
              <ul className="space-y-2">
                {logs.map((l) => (
                  <li key={l.id} className="rounded-[11px] bg-surface-2 p-3">
                    <div className="flex items-baseline justify-between">
                      <span className="text-[13.5px] font-medium">
                        {l.type === "strength"
                          ? l.slotLabel
                          : CARDIO_LABELS[l.cardioType]}
                      </span>
                      <span className="tnum text-[12px] text-fg-subtle">
                        {l.type === "strength"
                          ? l.durationMin
                            ? `${l.durationMin} 分钟`
                            : ""
                          : `${l.durationMin} 分钟${l.distanceKm ? ` · ${l.distanceKm} km` : ""}`}
                      </span>
                    </div>
                    {l.note ? (
                      <p className="mt-1 text-[12.5px] leading-relaxed text-fg-muted">
                        「{l.note}」
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {!isPast && sessions.length === 0 ? null : (
            <Button
              full
              onClick={() => {
                setLogSession(null);
                setLogOpen(true);
              }}
            >
              直接记录一次训练
            </Button>
          )}
        </div>
      </Sheet>

      <QuickLogSheet
        open={logOpen}
        onClose={() => {
          setLogOpen(false);
          onClose();
        }}
        date={date}
        session={logSession}
      />
    </>
  );
}

const PHASE_TEXT: Record<string, string> = {
  menstrual: "经期",
  follicular: "卵泡期",
  ovulation: "排卵期附近",
  luteal: "黄体期",
};
