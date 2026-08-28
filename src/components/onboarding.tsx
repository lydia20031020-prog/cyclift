"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Card,
  Chip,
  cn,
  Field,
  Input,
  Select,
  Textarea,
} from "./ui";
import { Wordmark } from "./app-shell";
import { uid, useStore } from "@/lib/store";
import { addDays, today, WEEKDAY_LABELS } from "@/lib/date";
import { buildSchedule } from "@/lib/schedule";
import { monthEnd } from "@/lib/date";
import {
  CARDIO_LABELS,
  EQUIPMENT_LABELS,
  GOAL_LABELS,
  SPLIT_PRESETS,
  type CardioType,
  type EquipmentAccess,
  type Profile,
  type SplitPlan,
  type SplitPreset,
  type SplitSlot,
  type TrainingGoal,
} from "@/lib/types";

const STEPS = ["欢迎", "生理周期", "训练节奏", "三分化", "有氧与目标", "条件"] as const;

interface Draft {
  nickname: string;
  trackCycle: boolean;
  lastPeriodStart: string;
  avgCycleLength: number;
  periodLength: number;
  regular: boolean;
  availableWeekdays: number[];
  weeklyStrengthGoal: number;
  weeklyCardioGoal: number;
  preset: SplitPreset;
  customSlots: Record<SplitSlot, string>;
  nextSlot: SplitSlot;
  cardioTypes: CardioType[];
  goals: TrainingGoal[];
  equipment: EquipmentAccess;
  injuries: string;
}

const INITIAL: Draft = {
  nickname: "",
  trackCycle: true,
  lastPeriodStart: addDays(today(), -14),
  avgCycleLength: 28,
  periodLength: 5,
  regular: true,
  availableWeekdays: [1, 2, 4, 6],
  weeklyStrengthGoal: 3,
  weeklyCardioGoal: 1,
  preset: "push-pull-legs",
  customSlots: { A: "A 组", B: "B 组", C: "C 组" },
  nextSlot: "A",
  cardioTypes: ["run"],
  goals: ["shape"],
  equipment: "gym",
  injuries: "",
};

export function Onboarding() {
  const { dispatch } = useStore();
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>(INITIAL);

  const patch = (p: Partial<Draft>) => setD((prev) => ({ ...prev, ...p }));

  const split: SplitPlan = useMemo(() => {
    if (d.preset === "custom") {
      return {
        preset: "custom",
        slots: d.customSlots,
        // 自定义方案不知道具体肌群，按「全身」处理，间隔约束仍然生效
        muscles: { A: ["全身"], B: ["全身"], C: ["全身"] },
      };
    }
    return { preset: d.preset, ...SPLIT_PRESETS[d.preset] };
  }, [d.preset, d.customSlots]);

  const canNext = useMemo(() => {
    if (step === 1 && d.trackCycle) {
      return (
        !!d.lastPeriodStart &&
        d.lastPeriodStart <= today() &&
        d.avgCycleLength >= 15 &&
        d.avgCycleLength <= 60 &&
        d.periodLength >= 1 &&
        d.periodLength <= 14
      );
    }
    if (step === 2) return d.availableWeekdays.length > 0;
    if (step === 3 && d.preset === "custom") {
      return Object.values(d.customSlots).every((v) => v.trim().length > 0);
    }
    if (step === 4) return d.cardioTypes.length > 0 && d.goals.length > 0;
    return true;
  }, [step, d]);

  function finish() {
    const profile: Profile = {
      nickname: d.nickname.trim() || undefined,
      cycle: {
        lastPeriodStart: d.lastPeriodStart,
        avgCycleLength: d.avgCycleLength,
        periodLength: d.periodLength,
        regular: d.regular,
        trackCycle: d.trackCycle,
      },
      sessionsPerWeek: d.weeklyStrengthGoal + d.weeklyCardioGoal,
      weeklyStrengthGoal: d.weeklyStrengthGoal,
      weeklyCardioGoal: d.weeklyCardioGoal,
      split,
      nextSlot: d.nextSlot,
      cardioTypes: d.cardioTypes,
      goals: d.goals,
      availableWeekdays: [...d.availableWeekdays].sort(),
      equipment: d.equipment,
      injuries: d.injuries.trim(),
      createdAt: new Date().toISOString(),
      onboardedAt: new Date().toISOString(),
    };

    dispatch({ type: "setProfile", profile });

    // 记录第一段经期，让预测立刻有据可依
    if (d.trackCycle) {
      dispatch({
        type: "addPeriod",
        period: {
          id: uid(),
          start: d.lastPeriodStart,
          end: addDays(d.lastPeriodStart, d.periodLength - 1),
        },
      });
    }

    // 直接把本月剩余的计划排好，首页立刻有内容
    const now = today();
    const { sessions } = buildSchedule({
      from: now,
      to: addDays(monthEnd(now), 30),
      profile,
      existing: [],
    });
    dispatch({ type: "setSessions", sessions });
  }

  const last = step === STEPS.length - 1;

  return (
    <div className="min-h-dvh bg-bg">
      <div className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-5 py-8 sm:py-14">
        <header className="mb-7">
          <Wordmark />
          <div className="mt-5 flex gap-1.5" aria-label={`第 ${step + 1} 步，共 ${STEPS.length} 步`}>
            {STEPS.map((s, i) => (
              <div
                key={s}
                className={cn(
                  "h-[3px] flex-1 rounded-full transition-colors duration-300",
                  i <= step ? "bg-brand" : "bg-line",
                )}
              />
            ))}
          </div>
          <p className="mt-2 text-[12px] text-fg-subtle">
            {step + 1} / {STEPS.length} · {STEPS[step]}
          </p>
        </header>

        <div key={step} className="animate-rise flex-1">
          {step === 0 && <StepWelcome d={d} patch={patch} />}
          {step === 1 && <StepCycle d={d} patch={patch} />}
          {step === 2 && <StepRhythm d={d} patch={patch} />}
          {step === 3 && <StepSplit d={d} patch={patch} split={split} />}
          {step === 4 && <StepCardio d={d} patch={patch} />}
          {step === 5 && <StepConditions d={d} patch={patch} />}
        </div>

        <footer className="safe-bottom sticky bottom-0 mt-8 flex gap-3 bg-bg pt-4">
          {step > 0 ? (
            <Button
              size="lg"
              className="shrink-0 whitespace-nowrap"
              onClick={() => setStep(step - 1)}
            >
              上一步
            </Button>
          ) : null}
          <Button
            size="lg"
            variant="primary"
            full
            disabled={!canNext}
            onClick={() => (last ? finish() : setStep(step + 1))}
          >
            {last ? "开始使用" : "继续"}
          </Button>
        </footer>
      </div>
    </div>
  );
}

type StepProps = { d: Draft; patch: (p: Partial<Draft>) => void };

function StepWelcome({ d, patch }: StepProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight">
          看见周期，安排训练，
          <br />
          积累力量。
        </h1>
        <p className="mt-3 text-[14px] leading-relaxed text-fg-muted">
          循力把生理周期、三分化力量训练和有氧放在同一条时间线上。
          不用再自己算「今天该练哪一组」「这周还差几次」。
        </p>
      </div>

      <Card className="border-brand-line bg-brand-soft/50 p-4">
        <h2 className="text-[13px] font-semibold text-brand">健康与训练内容只在这台设备上</h2>
        <ul className="mt-2 space-y-1.5 text-[13px] leading-relaxed text-fg-muted">
          <li>· 生理周期、身体状态和训练内容不会上传到服务器</li>
          <li>· 循力没有账号和云同步，只记录第一方匿名使用事件</li>
          <li>· 匿名统计不含 IP、昵称、周期日期、训练内容或评分，可在设置中关闭</li>
          <li>· 你随时可以在设置里导出备份，或一键删除本机全部内容</li>
          <li>· 清除浏览器数据会一并删除记录，建议定期导出备份</li>
        </ul>
      </Card>

      <Field label="怎么称呼你" hint="选填">
        <Input
          value={d.nickname}
          onChange={(e) => patch({ nickname: e.target.value })}
          placeholder="留空也没关系"
          maxLength={12}
        />
      </Field>
    </div>
  );
}

function StepCycle({ d, patch }: StepProps) {
  return (
    <div className="space-y-5">
      <StepHead
        title="生理周期"
        desc="用于预测下次经期，并把它和训练排在同一张日历上。你也可以只用训练功能。"
      />

      <div className="flex gap-2">
        <Chip active={d.trackCycle} tone="cycle" onClick={() => patch({ trackCycle: true })}>
          追踪生理周期
        </Chip>
        <Chip active={!d.trackCycle} onClick={() => patch({ trackCycle: false })}>
          暂不追踪
        </Chip>
      </div>

      {d.trackCycle ? (
        <>
          <Field label="最近一次月经开始日" required>
            <Input
              type="date"
              value={d.lastPeriodStart}
              max={today()}
              onChange={(e) => patch({ lastPeriodStart: e.target.value })}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="平均周期长度" hint="天">
              <Input
                type="number"
                inputMode="numeric"
                min={15}
                max={60}
                value={d.avgCycleLength}
                onChange={(e) => patch({ avgCycleLength: Number(e.target.value) })}
              />
            </Field>
            <Field label="经期长度" hint="天">
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={14}
                value={d.periodLength}
                onChange={(e) => patch({ periodLength: Number(e.target.value) })}
              />
            </Field>
          </div>

          <Field label="周期是否规律" group>
            <div className="flex gap-2">
              <Chip active={d.regular} tone="cycle" onClick={() => patch({ regular: true })}>
                比较规律
              </Chip>
              <Chip active={!d.regular} tone="cycle" onClick={() => patch({ regular: false })}>
                不太规律
              </Chip>
            </div>
            <p className="mt-2 text-[12px] leading-relaxed text-fg-subtle">
              不规律也没问题，循力会给出更宽的预测区间，并随着你记录的次数增多逐步修正。
            </p>
          </Field>
        </>
      ) : (
        <Card className="p-4 text-[13px] leading-relaxed text-fg-muted">
          好的。循力会只显示训练相关的内容，日历上不会出现任何周期信息。
          你随时可以在设置里打开。
        </Card>
      )}
    </div>
  );
}

function StepRhythm({ d, patch }: StepProps) {
  const toggleDay = (n: number) => {
    const has = d.availableWeekdays.includes(n);
    patch({
      availableWeekdays: has
        ? d.availableWeekdays.filter((x) => x !== n)
        : [...d.availableWeekdays, n],
    });
  };

  return (
    <div className="space-y-5">
      <StepHead
        title="训练节奏"
        desc="循力只会把训练排在你能练的日子里，并避免同一肌群连着两天。"
      />

      <Field label="一周里哪几天能训练" required group>
        {/* 显示顺序是周一到周日，0 是周日所以排在最后 */}
        <div className="flex gap-1.5">
          {[1, 2, 3, 4, 5, 6, 0].map((day) => (
            <button
              key={day}
              type="button"
              onClick={() => toggleDay(day)}
              aria-pressed={d.availableWeekdays.includes(day)}
              className={cn(
                "h-12 flex-1 rounded-[11px] border text-[14px] font-medium transition-all duration-150",
                d.availableWeekdays.includes(day)
                  ? "border-transparent bg-brand text-brand-fg"
                  : "border-line bg-surface text-fg-subtle hover:border-line-strong hover:text-fg",
              )}
            >
              {WEEKDAY_LABELS[day]}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[12px] text-fg-subtle">
          已选 {d.availableWeekdays.length} 天
        </p>
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="每周力量训练" hint="次">
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={7}
            value={d.weeklyStrengthGoal}
            onChange={(e) => patch({ weeklyStrengthGoal: Number(e.target.value) })}
          />
        </Field>
        <Field label="每周有氧训练" hint="次">
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={7}
            value={d.weeklyCardioGoal}
            onChange={(e) => patch({ weeklyCardioGoal: Number(e.target.value) })}
          />
        </Field>
      </div>

      <Card className="p-3.5 text-[12.5px] leading-relaxed text-fg-muted">
        你每周有 {d.availableWeekdays.length} 个可训练日，目标合计{" "}
        <span className="tnum font-semibold text-fg">
          {d.weeklyStrengthGoal + d.weeklyCardioGoal}
        </span>{" "}
        次
        {d.weeklyStrengthGoal + d.weeklyCardioGoal > d.availableWeekdays.length
          ? "，比可用天数多，循力会提示你哪些日子会冲突。"
          : "，安排得下。"}
      </Card>
    </div>
  );
}

function StepSplit({
  d,
  patch,
  split,
}: StepProps & { split: SplitPlan }) {
  const presets: { key: SplitPreset; label: string; desc: string }[] = [
    { key: "push-pull-legs", label: "推 / 拉 / 腿", desc: "最经典的三分化，肌群分工清晰" },
    { key: "upper-lower-full", label: "上肢 / 下肢 / 全身", desc: "每周频次高时更好恢复" },
    { key: "custom", label: "自定义 A / B / C", desc: "按你自己的方案命名" },
  ];

  return (
    <div className="space-y-5">
      <StepHead title="三分化方案" desc="循力会按 A → B → C 的顺序自动推进轮次。" />

      <div className="space-y-2">
        {presets.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => patch({ preset: p.key })}
            className={cn(
              "w-full rounded-[13px] border p-3.5 text-left transition-all duration-150",
              d.preset === p.key
                ? "border-brand bg-brand-soft"
                : "border-line bg-surface hover:border-line-strong",
            )}
          >
            <div className="flex items-center justify-between">
              <span
                className={cn(
                  "text-[14px] font-semibold",
                  d.preset === p.key && "text-brand",
                )}
              >
                {p.label}
              </span>
              <span
                className={cn(
                  "grid size-[18px] place-items-center rounded-full border-2 transition-colors",
                  d.preset === p.key ? "border-brand" : "border-line-strong",
                )}
              >
                {d.preset === p.key ? (
                  <span className="size-[8px] rounded-full bg-brand" />
                ) : null}
              </span>
            </div>
            <p className="mt-0.5 text-[12.5px] text-fg-muted">{p.desc}</p>
          </button>
        ))}
      </div>

      {d.preset === "custom" ? (
        <div className="grid grid-cols-3 gap-2.5">
          {(["A", "B", "C"] as SplitSlot[]).map((slot) => (
            <Field key={slot} label={`${slot} 组`}>
              <Input
                value={d.customSlots[slot]}
                maxLength={6}
                onChange={(e) =>
                  patch({ customSlots: { ...d.customSlots, [slot]: e.target.value } })
                }
              />
            </Field>
          ))}
        </div>
      ) : null}

      <Field label="下一次力量训练轮到哪一组" group>
        <div className="flex gap-2">
          {(["A", "B", "C"] as SplitSlot[]).map((slot) => (
            <Chip
              key={slot}
              active={d.nextSlot === slot}
              onClick={() => patch({ nextSlot: slot })}
            >
              {slot} · {split.slots[slot]}
            </Chip>
          ))}
        </div>
      </Field>
    </div>
  );
}

function StepCardio({ d, patch }: StepProps) {
  const toggleCardio = (c: CardioType) => {
    const has = d.cardioTypes.includes(c);
    patch({
      cardioTypes: has
        ? d.cardioTypes.filter((x) => x !== c)
        : [...d.cardioTypes, c],
    });
  };
  const toggleGoal = (g: TrainingGoal) => {
    const has = d.goals.includes(g);
    patch({ goals: has ? d.goals.filter((x) => x !== g) : [...d.goals, g] });
  };

  return (
    <div className="space-y-5">
      <StepHead title="有氧与目标" desc="可以多选。腿部主导的有氧会自动和腿日错开。" />

      <Field label="常用有氧方式" required group>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(CARDIO_LABELS) as CardioType[]).map((c) => (
            <Chip
              key={c}
              tone="cardio"
              active={d.cardioTypes.includes(c)}
              onClick={() => toggleCardio(c)}
            >
              {CARDIO_LABELS[c]}
            </Chip>
          ))}
        </div>
      </Field>

      <Field label="训练目标" required group>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(GOAL_LABELS) as TrainingGoal[]).map((g) => (
            <Chip key={g} active={d.goals.includes(g)} onClick={() => toggleGoal(g)}>
              {GOAL_LABELS[g]}
            </Chip>
          ))}
        </div>
      </Field>
    </div>
  );
}

function StepConditions({ d, patch }: StepProps) {
  return (
    <div className="space-y-5">
      <StepHead title="器械与身体条件" desc="这些只保存在本地，用来提醒你规避风险动作。" />

      <Field label="器械条件">
        <Select
          value={d.equipment}
          onChange={(e) => patch({ equipment: e.target.value as EquipmentAccess })}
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
          value={d.injuries}
          onChange={(e) => patch({ injuries: e.target.value })}
          placeholder="例如：右膝半月板旧伤，深蹲不过大重量；肩关节做过手术，避免过顶推举。"
        />
      </Field>

      <Card className="p-4 text-[13px] leading-relaxed text-fg-muted">
        循力提供的是排期和记录工具，不是医疗建议。
        身体出现持续疼痛、异常出血或其他不适，请咨询医生或专业教练。
      </Card>
    </div>
  );
}

function StepHead({ title, desc }: { title: string; desc: string }) {
  return (
    <div>
      <h1 className="text-[21px] font-semibold tracking-tight">{title}</h1>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-fg-muted">{desc}</p>
    </div>
  );
}
