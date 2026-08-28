"use client";

import { useMemo, useRef, useState } from "react";
import {
  Button,
  Card,
  CardHeader,
  Chip,
  cn,
  Divider,
  Field,
  Input,
  Select,
  Sheet,
  Textarea,
} from "@/components/ui";
import { uid, useStore } from "@/lib/store";
import { exportData, importData, storageFootprint } from "@/lib/storage";
import { addDays, formatCN, today, WEEKDAY_LABELS } from "@/lib/date";
import { computeCycleStatus, observedCycleLengths } from "@/lib/cycle";
import {
  CARDIO_LABELS,
  EQUIPMENT_LABELS,
  GOAL_LABELS,
  SPLIT_PRESETS,
  type CardioType,
  type EquipmentAccess,
  type Profile,
  type SplitPreset,
  type SplitSlot,
  type TrainingGoal,
} from "@/lib/types";

export default function SettingsPage() {
  const { data, dispatch, wipe, track } = useStore();
  const profile = data.profile!;

  const [periodOpen, setPeriodOpen] = useState(false);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const patch = (p: Partial<Profile>) =>
    dispatch({ type: "setProfile", profile: { ...profile, ...p } });

  // storageFootprint 读的是 localStorage，而 store 在 data 变化后才落盘，
  // 所以把 data 作为依赖传进去，让它跟着一起重算。
  const footprint = useMemo(() => storageFootprint(data), [data]);

  const cycleStatus = profile.cycle.trackCycle
    ? computeCycleStatus(data.periods, profile.cycle)
    : null;

  async function handleImport(file: File) {
    try {
      const next = await importData(file);
      dispatch({ type: "replaceAll", data: next });
      track("backup_imported");
      setImportMsg("导入成功，已覆盖当前数据。");
    } catch {
      setImportMsg("导入失败：文件不是有效的循力备份。");
    }
  }

  return (
    <div className="mx-auto w-full max-w-[620px] px-4 pt-5 md:max-w-none md:px-0 md:pt-0">
      <div className="mb-4">
        <h1 className="text-[19px] font-semibold tracking-tight">设置</h1>
      </div>

      <div className="space-y-3">
        <ProfileCard profile={profile} patch={patch} />

        <CycleCard
          profile={profile}
          patch={patch}
          periodCount={data.periods.length}
          observed={observedCycleLengths(data.periods)}
          nextPeriod={cycleStatus?.nextPeriodStart}
          onOpenPeriods={() => setPeriodOpen(true)}
        />

        <SplitCard profile={profile} patch={patch} />

        <RhythmCard profile={profile} patch={patch} />

        <AppearanceCard />

        <PrivacyCard
          footprint={footprint}
          analyticsEnabled={data.analyticsEnabled}
          onAnalyticsChange={(enabled) =>
            dispatch({ type: "setAnalyticsEnabled", enabled })
          }
          onExport={() => {
            exportData(data);
            track("backup_exported");
          }}
          onPickFile={() => fileRef.current?.click()}
          importMsg={importMsg}
          onWipe={() => setWipeOpen(true)}
        />

        <input
          ref={fileRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleImport(f);
            e.target.value = "";
          }}
        />

        <p className="px-1 pb-4 pt-2 text-center text-[11.5px] leading-relaxed text-fg-subtle">
          循力 CycLift · Train in sync with your cycle.
          <br />
          排期和记录工具，不提供医疗建议。
        </p>
      </div>

      {periodOpen ? <PeriodSheet onClose={() => setPeriodOpen(false)} /> : null}

      <Sheet
        open={wipeOpen}
        onClose={() => setWipeOpen(false)}
        title="彻底删除所有数据"
        footer={
          <div className="flex gap-2.5">
            <Button full onClick={() => setWipeOpen(false)}>
              取消
            </Button>
            <Button
              variant="danger"
              full
              onClick={() => {
                wipe();
                setWipeOpen(false);
              }}
            >
              确认删除全部
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-[13.5px] leading-relaxed text-fg-muted">
          <p>
            这会从这台设备上抹掉你的全部记录，包括生理周期、训练安排、训练记录、
            体感备忘和个人设置。
          </p>
          <p className="font-medium text-danger">
            删除后无法恢复，循力没有云端副本可以找回。
          </p>
          <p>如果只是想换台设备，建议先导出备份，再删除。</p>
          <div className="tnum rounded-[11px] bg-surface-2 p-3 text-[12.5px]">
            即将删除：{data.periods.length} 条周期记录 · {data.sessions.length} 条训练安排 ·{" "}
            {data.logs.length} 条训练记录 · {data.readiness.length} 条状态评估
          </div>
        </div>
      </Sheet>
    </div>
  );
}

/* --------------------------------- 个人资料 -------------------------------- */

function ProfileCard({
  profile,
  patch,
}: {
  profile: Profile;
  patch: (p: Partial<Profile>) => void;
}) {
  const toggleGoal = (g: TrainingGoal) => {
    const has = profile.goals.includes(g);
    const next = has ? profile.goals.filter((x) => x !== g) : [...profile.goals, g];
    if (next.length) patch({ goals: next });
  };

  return (
    <Card>
      <CardHeader title="个人资料" />
      <div className="space-y-4 px-4 pb-4">
        <Field label="称呼" hint="选填">
          <Input
            value={profile.nickname ?? ""}
            maxLength={12}
            onChange={(e) => patch({ nickname: e.target.value || undefined })}
            placeholder="留空也没关系"
          />
        </Field>

        <Field label="训练目标" group>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(GOAL_LABELS) as TrainingGoal[]).map((g) => (
              <Chip
                key={g}
                active={profile.goals.includes(g)}
                onClick={() => toggleGoal(g)}
              >
                {GOAL_LABELS[g]}
              </Chip>
            ))}
          </div>
        </Field>

        <Field label="器械条件">
          <Select
            value={profile.equipment}
            onChange={(e) =>
              patch({ equipment: e.target.value as EquipmentAccess })
            }
          >
            {(Object.keys(EQUIPMENT_LABELS) as EquipmentAccess[]).map((k) => (
              <option key={k} value={k}>
                {EQUIPMENT_LABELS[k]}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="旧伤或需要规避的动作" hint="选填">
          <Textarea
            value={profile.injuries}
            onChange={(e) => patch({ injuries: e.target.value })}
            placeholder="例如：右膝半月板旧伤，深蹲不过大重量。"
          />
        </Field>
      </div>
    </Card>
  );
}

/* --------------------------------- 周期设置 -------------------------------- */

function CycleCard({
  profile,
  patch,
  periodCount,
  observed,
  nextPeriod,
  onOpenPeriods,
}: {
  profile: Profile;
  patch: (p: Partial<Profile>) => void;
  periodCount: number;
  observed: number[];
  nextPeriod?: string;
  onOpenPeriods: () => void;
}) {
  const c = profile.cycle;
  const setCycle = (p: Partial<Profile["cycle"]>) =>
    patch({ cycle: { ...c, ...p } });

  return (
    <Card>
      <CardHeader
        title="生理周期"
        subtitle={
          c.trackCycle
            ? nextPeriod
              ? `下次预计 ${formatCN(nextPeriod)}`
              : undefined
            : "当前已关闭，日历上不会显示周期信息"
        }
        action={
          c.trackCycle ? (
            <Button size="sm" onClick={onOpenPeriods}>
              管理记录
            </Button>
          ) : null
        }
      />
      <div className="space-y-4 px-4 pb-4">
        <div className="flex gap-2">
          <Chip
            active={c.trackCycle}
            tone="cycle"
            onClick={() => setCycle({ trackCycle: true })}
          >
            追踪周期
          </Chip>
          <Chip
            active={!c.trackCycle}
            onClick={() => setCycle({ trackCycle: false })}
          >
            关闭追踪
          </Chip>
        </div>

        {c.trackCycle ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="平均周期" hint="天">
                <Input
                  type="number"
                  inputMode="numeric"
                  min={15}
                  max={60}
                  value={c.avgCycleLength}
                  onChange={(e) =>
                    setCycle({ avgCycleLength: Number(e.target.value) || 28 })
                  }
                />
              </Field>
              <Field label="经期长度" hint="天">
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={14}
                  value={c.periodLength}
                  onChange={(e) =>
                    setCycle({ periodLength: Number(e.target.value) || 5 })
                  }
                />
              </Field>
            </div>

            <Field label="周期规律性" group>
              <div className="flex gap-2">
                <Chip
                  active={c.regular}
                  tone="cycle"
                  onClick={() => setCycle({ regular: true })}
                >
                  比较规律
                </Chip>
                <Chip
                  active={!c.regular}
                  tone="cycle"
                  onClick={() => setCycle({ regular: false })}
                >
                  不太规律
                </Chip>
              </div>
            </Field>

            <div className="tnum rounded-[11px] bg-surface-2 p-3 text-[12.5px] leading-relaxed text-fg-muted">
              已记录 {periodCount} 段经期
              {observed.length
                ? ` · 实测间隔 ${observed.slice(-4).join(" / ")} 天`
                : " · 记录满两段后会用实测值替代设置值预测"}
            </div>
          </>
        ) : null}
      </div>
    </Card>
  );
}

/* -------------------------------- 三分化设置 ------------------------------- */

function SplitCard({
  profile,
  patch,
}: {
  profile: Profile;
  patch: (p: Partial<Profile>) => void;
}) {
  const setPreset = (preset: SplitPreset) => {
    if (preset === "custom") {
      patch({
        split: {
          preset: "custom",
          slots: profile.split.slots,
          muscles: { A: ["全身"], B: ["全身"], C: ["全身"] },
        },
      });
      return;
    }
    patch({ split: { preset, ...SPLIT_PRESETS[preset] } });
  };

  const renameSlot = (slot: SplitSlot, name: string) =>
    patch({
      split: {
        ...profile.split,
        preset: "custom",
        slots: { ...profile.split.slots, [slot]: name },
      },
    });

  const presets: { key: SplitPreset; label: string }[] = [
    { key: "push-pull-legs", label: "推 / 拉 / 腿" },
    { key: "upper-lower-full", label: "上肢 / 下肢 / 全身" },
    { key: "custom", label: "自定义" },
  ];

  return (
    <Card>
      <CardHeader
        title="三分化方案"
        subtitle="改动只影响之后的排期，历史记录保留原来的名称"
      />
      <div className="space-y-4 px-4 pb-4">
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <Chip
              key={p.key}
              active={profile.split.preset === p.key}
              onClick={() => setPreset(p.key)}
            >
              {p.label}
            </Chip>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {(["A", "B", "C"] as SplitSlot[]).map((slot) => (
            <Field key={slot} label={`${slot} 组`}>
              <Input
                value={profile.split.slots[slot]}
                maxLength={6}
                onChange={(e) => renameSlot(slot, e.target.value)}
              />
            </Field>
          ))}
        </div>

        <Field label="下一次力量训练轮到" group>
          <div className="flex gap-2">
            {(["A", "B", "C"] as SplitSlot[]).map((slot) => (
              <Chip
                key={slot}
                active={profile.nextSlot === slot}
                onClick={() => patch({ nextSlot: slot })}
              >
                {profile.split.slots[slot]}
              </Chip>
            ))}
          </div>
          <p className="mt-2 text-[11.5px] leading-relaxed text-fg-subtle">
            有完成记录时，轮次会按实际完成的最后一组往后推，这里的设置只作为起点。
          </p>
        </Field>
      </div>
    </Card>
  );
}

/* -------------------------------- 训练节奏 -------------------------------- */

function RhythmCard({
  profile,
  patch,
}: {
  profile: Profile;
  patch: (p: Partial<Profile>) => void;
}) {
  const toggleDay = (n: number) => {
    const has = profile.availableWeekdays.includes(n);
    const next = has
      ? profile.availableWeekdays.filter((x) => x !== n)
      : [...profile.availableWeekdays, n];
    if (next.length) patch({ availableWeekdays: next.sort() });
  };

  const toggleCardio = (c: CardioType) => {
    const has = profile.cardioTypes.includes(c);
    const next = has
      ? profile.cardioTypes.filter((x) => x !== c)
      : [...profile.cardioTypes, c];
    if (next.length) patch({ cardioTypes: next });
  };

  return (
    <Card>
      <CardHeader title="训练节奏与目标" />
      <div className="space-y-4 px-4 pb-4">
        <Field label="可训练日" group>
          <div className="flex gap-1.5">
            {[1, 2, 3, 4, 5, 6, 0].map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => toggleDay(day)}
                aria-pressed={profile.availableWeekdays.includes(day)}
                className={cn(
                  "h-11 flex-1 rounded-[11px] border text-[14px] font-medium transition-all duration-150",
                  profile.availableWeekdays.includes(day)
                    ? "border-transparent bg-brand text-brand-fg"
                    : "border-line bg-surface text-fg-subtle hover:border-line-strong hover:text-fg",
                )}
              >
                {WEEKDAY_LABELS[day]}
              </button>
            ))}
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="每周力量训练" hint="次">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={7}
              value={profile.weeklyStrengthGoal}
              onChange={(e) =>
                patch({
                  weeklyStrengthGoal: Number(e.target.value) || 0,
                  sessionsPerWeek:
                    (Number(e.target.value) || 0) + profile.weeklyCardioGoal,
                })
              }
            />
          </Field>
          <Field label="每周有氧训练" hint="次">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={7}
              value={profile.weeklyCardioGoal}
              onChange={(e) =>
                patch({
                  weeklyCardioGoal: Number(e.target.value) || 0,
                  sessionsPerWeek:
                    profile.weeklyStrengthGoal + (Number(e.target.value) || 0),
                })
              }
            />
          </Field>
        </div>

        <Field label="常用有氧方式" group>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(CARDIO_LABELS) as CardioType[]).map((c) => (
              <Chip
                key={c}
                tone="cardio"
                active={profile.cardioTypes.includes(c)}
                onClick={() => toggleCardio(c)}
              >
                {CARDIO_LABELS[c]}
              </Chip>
            ))}
          </div>
        </Field>
      </div>
    </Card>
  );
}

/* --------------------------------- 外观设置 -------------------------------- */

function AppearanceCard() {
  const { data, dispatch } = useStore();
  const options: { key: typeof data.theme; label: string }[] = [
    { key: "system", label: "跟随系统" },
    { key: "light", label: "浅色" },
    { key: "dark", label: "深色" },
  ];

  return (
    <Card>
      <CardHeader title="外观" />
      <div className="px-4 pb-4">
        <div className="flex gap-2">
          {options.map((o) => (
            <Chip
              key={o.key}
              active={data.theme === o.key}
              onClick={() => dispatch({ type: "setTheme", theme: o.key })}
            >
              {o.label}
            </Chip>
          ))}
        </div>
      </div>
    </Card>
  );
}

/* --------------------------------- 隐私数据 -------------------------------- */

function PrivacyCard({
  footprint,
  analyticsEnabled,
  onAnalyticsChange,
  onExport,
  onPickFile,
  importMsg,
  onWipe,
}: {
  footprint: string;
  analyticsEnabled: boolean;
  onAnalyticsChange: (enabled: boolean) => void;
  onExport: () => void;
  onPickFile: () => void;
  importMsg: string | null;
  onWipe: () => void;
}) {
  return (
    <Card>
      <CardHeader title="隐私与数据" subtitle={`本地占用约 ${footprint}`} />
      <div className="space-y-4 px-4 pb-4">
        <ul className="space-y-1.5 text-[13px] leading-relaxed text-fg-muted">
          <li>· 生理周期和训练数据全部保存在这台设备的浏览器里</li>
          <li>· 仅发送页面访问和功能操作等第一方匿名使用事件</li>
          <li>· 匿名统计不含 IP、昵称、周期日期、训练内容、备注或状态评分</li>
          <li>· 没有第三方统计、广告或跨站追踪代码</li>
          <li>· 清除浏览器数据、卸载 App 会一并删除记录，建议定期导出备份</li>
        </ul>

        <Divider />

        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[13px] font-medium text-fg">匿名使用统计</div>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-fg-subtle">
              关闭后不再发送事件，并删除此设备的匿名标识。
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={analyticsEnabled}
            aria-label="匿名使用统计"
            onClick={() => onAnalyticsChange(!analyticsEnabled)}
            className={cn(
              "relative h-7 w-12 shrink-0 rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
              analyticsEnabled
                ? "border-cardio bg-cardio"
                : "border-line-strong bg-surface-2",
            )}
          >
            <span
              className={cn(
                "absolute top-[3px] size-5 rounded-full bg-white shadow-sm transition-transform",
                analyticsEnabled ? "translate-x-[23px]" : "translate-x-[3px]",
              )}
            />
          </button>
        </div>

        <Divider />

        <div className="flex flex-wrap gap-2.5">
          <Button onClick={onExport}>导出备份</Button>
          <Button onClick={onPickFile}>从备份导入</Button>
        </div>

        {importMsg ? (
          <p
            className={cn(
              "rounded-[11px] px-3 py-2 text-[12.5px]",
              importMsg.includes("失败")
                ? "bg-danger-soft text-danger"
                : "bg-cardio-soft text-cardio",
            )}
          >
            {importMsg}
          </p>
        ) : (
          <p className="text-[11.5px] leading-relaxed text-fg-subtle">
            导入会覆盖当前设备上的全部数据，建议先导出一份当前的备份。
          </p>
        )}

        <Divider />

        <div>
          <Button variant="danger" onClick={onWipe}>
            彻底删除所有数据
          </Button>
          <p className="mt-2 text-[11.5px] leading-relaxed text-fg-subtle">
            删除后无法恢复。
          </p>
        </div>
      </div>
    </Card>
  );
}

/* --------------------------------- 经期记录 -------------------------------- */

function PeriodSheet({ onClose }: { onClose: () => void }) {
  const { data, dispatch } = useStore();
  const profile = data.profile!;
  const [start, setStart] = useState(today());
  const [end, setEnd] = useState("");

  const sorted = useMemo(
    () => [...data.periods].sort((a, b) => (a.start < b.start ? 1 : -1)),
    [data.periods],
  );

  function add() {
    if (!start || start > today()) return;
    dispatch({
      type: "addPeriod",
      period: {
        id: uid(),
        start,
        end: end || addDays(start, profile.cycle.periodLength - 1),
      },
    });
    setStart(today());
    setEnd("");
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="经期记录"
      footer={
        <Button variant="primary" size="lg" full disabled={!start} onClick={add}>
          添加这段记录
        </Button>
      }
    >
      <div className="space-y-5">
        <p className="text-[13px] leading-relaxed text-fg-muted">
          记录得越多，预测越准。留空结束日期会按你设置的经期长度自动填。
        </p>

        <div className="grid grid-cols-2 gap-3">
          <Field label="开始日期" required>
            <Input
              type="date"
              value={start}
              max={today()}
              onChange={(e) => setStart(e.target.value)}
            />
          </Field>
          <Field label="结束日期" hint="选填">
            <Input
              type="date"
              value={end}
              min={start}
              max={today()}
              onChange={(e) => setEnd(e.target.value)}
            />
          </Field>
        </div>

        <Divider />

        <div>
          <div className="mb-2 text-[13px] font-medium">
            历史记录 · {sorted.length} 段
          </div>
          {sorted.length === 0 ? (
            <p className="text-[13px] text-fg-subtle">还没有记录。</p>
          ) : (
            <ul className="space-y-1.5">
              {sorted.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center gap-3 rounded-[11px] border border-line px-3 py-2.5"
                >
                  <span className="size-[6px] shrink-0 rounded-full bg-cycle" />
                  <span className="tnum flex-1 text-[13.5px]">
                    {formatCN(p.start)}
                    {p.end ? ` – ${formatCN(p.end)}` : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => dispatch({ type: "removePeriod", id: p.id })}
                    aria-label="删除这段记录"
                    className="shrink-0 rounded-full p-1 text-fg-subtle transition-colors hover:bg-danger-soft hover:text-danger"
                  >
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
                      <path
                        d="M4 4l8 8M12 4l-8 8"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Sheet>
  );
}
