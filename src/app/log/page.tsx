"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Card,
  Chip,
  cn,
  EmptyState,
  Pill,
  Sheet,
  Stat,
} from "@/components/ui";
import { useStore } from "@/lib/store";
import {
  formatCN,
  formatPace,
  monthKey,
  relativeCN,
  today,
  weekStart,
} from "@/lib/date";
import { phaseOn } from "@/lib/cycle";
import { QuickLogSheet } from "@/components/quick-log";
import {
  CARDIO_LABELS,
  FEEL_TAG_LABELS,
  PHASE_LABELS,
  type CardioLog,
  type StrengthLog,
  type WorkoutLog,
} from "@/lib/types";

type Filter = "all" | "strength" | "cardio";

export default function LogPage() {
  const { data, dispatch } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const [logOpen, setLogOpen] = useState(false);
  const [detail, setDetail] = useState<WorkoutLog | null>(null);

  const logs = useMemo(() => {
    const list = [...data.logs].sort((a, b) =>
      a.date === b.date
        ? b.createdAt.localeCompare(a.createdAt)
        : a.date < b.date
          ? 1
          : -1,
    );
    if (filter === "all") return list;
    return list.filter((l) => l.type === filter);
  }, [data.logs, filter]);

  const grouped = useMemo(() => {
    const m = new Map<string, WorkoutLog[]>();
    for (const l of logs) {
      const k = monthKey(l.date);
      const arr = m.get(k) ?? [];
      arr.push(l);
      m.set(k, arr);
    }
    return [...m.entries()];
  }, [logs]);

  const weekSummary = useMemo(() => {
    const ws = weekStart(today());
    const inWeek = data.logs.filter((l) => l.date >= ws);
    const strength = inWeek.filter((l) => l.type === "strength").length;
    const cardio = inWeek.filter((l): l is CardioLog => l.type === "cardio");
    const cardioMin = cardio.reduce((s, c) => s + (c.durationMin || 0), 0);
    const strengthMin = inWeek
      .filter((l): l is StrengthLog => l.type === "strength")
      .reduce((s, c) => s + (c.durationMin || 0), 0);
    return {
      strength,
      cardio: cardio.length,
      totalMin: cardioMin + strengthMin,
    };
  }, [data.logs]);

  return (
    <div className="mx-auto w-full max-w-[620px] px-4 pt-5 md:max-w-none md:px-0 md:pt-0">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-[19px] font-semibold tracking-tight">训练记录</h1>
          <p className="mt-0.5 text-[12.5px] text-fg-subtle">
            共 {data.logs.length} 条
          </p>
        </div>
        <Button variant="primary" onClick={() => setLogOpen(true)}>
          + 记一次
        </Button>
      </div>

      <Card className="mb-3">
        <div className="grid grid-cols-3 gap-3 p-4">
          <Stat label="本周力量" value={weekSummary.strength} unit="次" tone="brand" />
          <Stat label="本周有氧" value={weekSummary.cardio} unit="次" tone="cardio" />
          <Stat
            label="本周总时长"
            value={Math.round(weekSummary.totalMin / 60 * 10) / 10}
            unit="小时"
          />
        </div>
      </Card>

      <div className="mb-3 flex gap-2">
        <Chip active={filter === "all"} onClick={() => setFilter("all")}>
          全部
        </Chip>
        <Chip active={filter === "strength"} onClick={() => setFilter("strength")}>
          力量
        </Chip>
        <Chip
          active={filter === "cardio"}
          tone="cardio"
          onClick={() => setFilter("cardio")}
        >
          有氧
        </Chip>
      </div>

      {logs.length === 0 ? (
        <Card>
          <EmptyState
            title="还没有训练记录"
            hint="练完之后记一笔，下次练同样的部位时会自动提醒你上次的重量和体感。"
            action={
              <Button variant="primary" onClick={() => setLogOpen(true)}>
                记录第一次训练
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {grouped.map(([mk, items]) => (
            <div key={mk}>
              <h2 className="mb-2 px-1 text-[12px] font-medium uppercase tracking-[0.06em] text-fg-subtle">
                {mk.replace("-", " 年 ")} 月 · {items.length} 次
              </h2>
              <Card className="overflow-hidden">
                <ul>
                  {items.map((l) => (
                    <li key={l.id}>
                      <button
                        type="button"
                        onClick={() => setDetail(l)}
                        className="flex w-full items-center gap-3 border-b border-line px-4 py-3 text-left transition-colors last:border-0 hover:bg-surface-2"
                      >
                        <div
                          className={cn(
                            "grid size-9 shrink-0 place-items-center rounded-[10px] text-[11px] font-semibold",
                            l.type === "strength"
                              ? "bg-brand-soft text-brand"
                              : "bg-cardio-soft text-cardio",
                          )}
                        >
                          {l.type === "strength" ? l.slot : "有氧"}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[14px] font-medium">
                            {l.type === "strength"
                              ? l.slotLabel
                              : CARDIO_LABELS[l.cardioType]}
                          </div>
                          <div className="tnum mt-0.5 truncate text-[12px] text-fg-subtle">
                            {formatCN(l.date)}
                            {l.durationMin ? ` · ${l.durationMin} 分钟` : ""}
                            {l.type === "cardio" && l.distanceKm
                              ? ` · ${l.distanceKm} km`
                              : ""}
                            {l.type === "strength" && l.exercises.length
                              ? ` · ${l.exercises.length} 个动作`
                              : ""}
                          </div>
                        </div>
                        {l.feelTags.length ? (
                          <Pill tone="neutral">{FEEL_TAG_LABELS[l.feelTags[0]]}</Pill>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          ))}
        </div>
      )}

      <QuickLogSheet open={logOpen} onClose={() => setLogOpen(false)} date={today()} />

      {detail ? (
        <LogDetail
          log={detail}
          onClose={() => setDetail(null)}
          onDelete={() => {
            dispatch({ type: "removeLog", id: detail.id });
            setDetail(null);
          }}
        />
      ) : null}
    </div>
  );
}

function LogDetail({
  log,
  onClose,
  onDelete,
}: {
  log: WorkoutLog;
  onClose: () => void;
  onDelete: () => void;
}) {
  const { data } = useStore();
  const profile = data.profile!;
  const [confirming, setConfirming] = useState(false);

  const phase = profile.cycle.trackCycle
    ? phaseOn(log.date, data.periods, profile.cycle)
    : null;

  return (
    <Sheet
      open
      onClose={onClose}
      title={`${formatCN(log.date)} · ${
        log.type === "strength" ? log.slotLabel : CARDIO_LABELS[log.cardioType]
      }`}
      footer={
        confirming ? (
          <div className="flex gap-2.5">
            <Button full onClick={() => setConfirming(false)}>
              取消
            </Button>
            <Button variant="danger" full onClick={onDelete}>
              确认删除
            </Button>
          </div>
        ) : (
          <Button variant="ghost" full onClick={() => setConfirming(true)}>
            删除这条记录
          </Button>
        )
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={log.type === "strength" ? "brand" : "cardio"}>
            {log.type === "strength" ? "力量训练" : "有氧训练"}
          </Pill>
          {phase ? (
            <Pill tone="cycle">
              {PHASE_LABELS[phase.phase]} · 第 {phase.dayOfCycle} 天
            </Pill>
          ) : null}
          <span className="text-[12.5px] text-fg-subtle">
            {relativeCN(log.date)}
          </span>
        </div>

        {log.type === "cardio" ? (
          <div className="grid grid-cols-3 gap-3">
            <Stat label="时长" value={log.durationMin} unit="分钟" tone="cardio" />
            <Stat label="距离" value={log.distanceKm ?? "—"} unit="km" />
            <Stat label="配速" value={formatPace(log.paceSecPerKm)} unit="/km" />
            {log.avgHr ? <Stat label="平均心率" value={log.avgHr} unit="bpm" /> : null}
            {log.maxHr ? <Stat label="最高心率" value={log.maxHr} unit="bpm" /> : null}
            {log.calories ? <Stat label="热量" value={log.calories} unit="kcal" /> : null}
            {log.rpe ? <Stat label="主观强度" value={log.rpe} unit="/10" /> : null}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            <Stat
              label="时长"
              value={log.durationMin ?? "—"}
              unit={log.durationMin ? "分钟" : undefined}
              tone="brand"
            />
            <Stat label="动作数" value={log.exercises.length} unit="个" />
            <Stat
              label="总容量"
              value={Math.round(totalVolume(log))}
              unit="kg"
              hint="重量 × 次数累计"
            />
          </div>
        )}

        {log.feelTags.length ? (
          <div>
            <div className="mb-2 text-[13px] font-medium">今日体感</div>
            <div className="flex flex-wrap gap-2">
              {log.feelTags.map((t) => (
                <Pill key={t}>{FEEL_TAG_LABELS[t]}</Pill>
              ))}
            </div>
          </div>
        ) : null}

        {log.note ? (
          <div>
            <div className="mb-2 text-[13px] font-medium">复盘备忘</div>
            <p className="rounded-[11px] bg-surface-2 p-3.5 text-[13.5px] leading-relaxed text-fg-muted">
              {log.note}
            </p>
          </div>
        ) : null}

        {log.type === "strength" && log.exercises.length ? (
          <div>
            <div className="mb-2 text-[13px] font-medium">动作明细</div>
            <div className="space-y-2.5">
              {log.exercises.map((ex) => (
                <Card key={ex.id} className="overflow-hidden">
                  <div className="border-b border-line bg-surface-2/50 px-3 py-2 text-[13.5px] font-medium">
                    {ex.name}
                  </div>
                  <div className="px-3 py-2">
                    <div className="tnum grid grid-cols-4 gap-2 pb-1 text-[11px] text-fg-subtle">
                      <span>组</span>
                      <span>重量</span>
                      <span>次数</span>
                      <span>RPE</span>
                    </div>
                    {ex.sets.map((s, i) => (
                      <div
                        key={s.id}
                        className="tnum grid grid-cols-4 gap-2 border-t border-line py-1.5 text-[13px]"
                      >
                        <span className="text-fg-subtle">{i + 1}</span>
                        <span>{s.weight ?? "—"}{s.weight ? " kg" : ""}</span>
                        <span>{s.reps ?? "—"}</span>
                        <span className="text-fg-muted">{s.rpe ?? "—"}</span>
                      </div>
                    ))}
                  </div>
                </Card>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

function totalVolume(l: StrengthLog): number {
  return l.exercises.reduce(
    (sum, ex) =>
      sum +
      ex.sets.reduce((s, set) => s + (set.weight ?? 0) * (set.reps ?? 0), 0),
    0,
  );
}
