"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { cn } from "@/components/ui";

type RangeDays = 7 | 30 | 90;

interface AnalyticsSummary {
  periodDays: RangeDays;
  generatedAt: string;
  totals: {
    visitors: number;
    sessions: number;
    pageViews: number;
    actions: number;
    newVisitors: number;
    returningVisitors: number;
    pagesPerSession: number;
  };
  daily: Array<{
    date: string;
    visitors: number;
    pageViews: number;
    actions: number;
  }>;
  pages: Array<{ path: string; views: number; visitors: number }>;
  events: Array<{ type: string; count: number; visitors: number }>;
  devices: Array<{ device: string; sessions: number }>;
  sources: Array<{ source: string; sessions: number }>;
  recentSessions: Array<{
    sessionId: string;
    visitor: string;
    startedAt: string;
    lastSeenAt: string;
    pageViews: number;
    actions: number;
    device: string;
    source: string;
  }>;
}

const ADMIN_AVAILABLE = !process.env.NEXT_PUBLIC_BASE_PATH;
const EVENT_LABELS: Record<string, string> = {
  onboarding_completed: "完成首次设置",
  workout_logged: "记录训练",
  readiness_saved: "保存状态评估",
  schedule_generated: "生成智能排期",
  backup_exported: "导出备份",
  backup_imported: "导入备份",
};
const DEVICE_LABELS: Record<string, string> = {
  mobile: "手机",
  tablet: "平板",
  desktop: "电脑",
};
const number = new Intl.NumberFormat("zh-CN");

export default function AdminPage() {
  const [days, setDays] = useState<RangeDays>(30);
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(ADMIN_AVAILABLE);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!ADMIN_AVAILABLE) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/analytics/admin/summary?days=${days}`, {
        cache: "no-store",
        credentials: "same-origin",
        signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setSummary((await response.json()) as AnalyticsSummary);
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setError("统计数据暂时无法读取，请稍后重试。");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    const controller = new AbortController();
    // 初次挂载时从受保护的后台 API 拉取外部数据。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (!ADMIN_AVAILABLE) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg px-5 text-center">
        <div>
          <h1 className="text-[20px] font-semibold">循力使用统计</h1>
          <p className="mt-2 text-[13px] text-fg-muted">
            管理后台仅在 www.cyclift.lydiaowo.com 提供。
          </p>
        </div>
      </main>
    );
  }

  const totals = summary?.totals;

  return (
    <main className="min-h-dvh bg-bg text-fg">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-4 py-4 md:px-7">
          <div>
            <h1 className="text-[18px] font-semibold">循力使用统计</h1>
            <p className="mt-0.5 text-[11.5px] text-fg-subtle">
              {summary ? `更新于 ${formatDateTime(summary.generatedAt)}` : "匿名事件看板"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-[7px] border border-line-strong bg-surface-2 p-0.5" aria-label="统计范围">
              {([7, 30, 90] as RangeDays[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={days === value}
                  onClick={() => setDays(value)}
                  className={cn(
                    "h-8 min-w-12 rounded-[5px] px-2.5 text-[12.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand",
                    days === value
                      ? "bg-surface text-fg shadow-sm"
                      : "text-fg-muted hover:text-fg",
                  )}
                >
                  {value}天
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="h-9 rounded-[7px] border border-line-strong bg-surface px-3 text-[12.5px] font-medium text-fg-muted hover:bg-surface-2 disabled:opacity-50"
            >
              {loading ? "刷新中" : "刷新"}
            </button>
            <a
              href={`/api/analytics/admin/export.csv?days=${days}`}
              className="inline-flex h-9 items-center rounded-[7px] bg-fg px-3 text-[12.5px] font-medium text-bg hover:opacity-85"
            >
              导出 CSV
            </a>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1280px] px-4 py-5 md:px-7 md:py-7">
        {error ? (
          <div className="mb-5 flex items-center justify-between gap-4 rounded-[7px] border border-danger/30 bg-danger-soft px-4 py-3 text-[13px] text-danger">
            <span>{error}</span>
            <button type="button" className="font-medium" onClick={() => void load()}>
              重试
            </button>
          </div>
        ) : null}

        <section className="grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded-[7px] border border-line bg-surface sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0">
          <Metric label="活跃用户" value={totals?.visitors} loading={loading && !summary} />
          <Metric label="会话" value={totals?.sessions} loading={loading && !summary} />
          <Metric
            label="页面访问"
            value={totals?.pageViews}
            note={totals ? `${totals.pagesPerSession} 页/会话` : undefined}
            loading={loading && !summary}
          />
          <Metric label="功能操作" value={totals?.actions} loading={loading && !summary} />
          <Metric label="新用户" value={totals?.newVisitors} loading={loading && !summary} />
          <Metric label="回访用户" value={totals?.returningVisitors} loading={loading && !summary} />
        </section>

        <section className="mt-5 rounded-[7px] border border-line bg-surface">
          <SectionHead title="每日趋势" subtitle={`最近 ${days} 天`} />
          <div className="px-3 pb-4 md:px-5">
            <TrendChart daily={summary?.daily ?? []} />
          </div>
        </section>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <DataSection title="页面排行">
            <SimpleTable
              empty="暂无页面访问"
              headers={["页面", "访问", "用户"]}
              rows={(summary?.pages ?? []).map((item) => [
                item.path,
                number.format(item.views),
                number.format(item.visitors),
              ])}
            />
          </DataSection>
          <DataSection title="功能使用">
            <SimpleTable
              empty="暂无功能操作"
              headers={["操作", "次数", "用户"]}
              rows={(summary?.events ?? []).map((item) => [
                EVENT_LABELS[item.type] ?? item.type,
                number.format(item.count),
                number.format(item.visitors),
              ])}
            />
          </DataSection>
        </div>

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <DataSection title="访问来源">
            <Breakdown
              empty="暂无来源数据"
              items={(summary?.sources ?? []).map((item) => ({
                label: sourceLabel(item.source),
                value: item.sessions,
              }))}
            />
          </DataSection>
          <DataSection title="设备">
            <Breakdown
              empty="暂无设备数据"
              items={(summary?.devices ?? []).map((item) => ({
                label: DEVICE_LABELS[item.device] ?? item.device,
                value: item.sessions,
              }))}
            />
          </DataSection>
        </div>

        <section className="mt-5 overflow-hidden rounded-[7px] border border-line bg-surface">
          <SectionHead title="最近匿名会话" subtitle="最多显示 20 条" />
          <RecentSessions sessions={summary?.recentSessions ?? []} />
        </section>
      </div>
    </main>
  );
}

function Metric({
  label,
  value,
  note,
  loading,
}: {
  label: string;
  value?: number;
  note?: string;
  loading: boolean;
}) {
  return (
    <div className="min-h-[94px] px-4 py-4">
      <div className="text-[11.5px] font-medium text-fg-muted">{label}</div>
      <div className="tnum mt-2 text-[25px] font-semibold leading-none">
        {loading ? <span className="text-fg-subtle">--</span> : number.format(value ?? 0)}
      </div>
      {note ? <div className="mt-1.5 text-[10.5px] text-fg-subtle">{note}</div> : null}
    </div>
  );
}

function SectionHead({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-4 py-3.5 md:px-5">
      <h2 className="text-[13.5px] font-semibold">{title}</h2>
      {subtitle ? <span className="text-[11px] text-fg-subtle">{subtitle}</span> : null}
    </div>
  );
}

function DataSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[7px] border border-line bg-surface">
      <SectionHead title={title} />
      {children}
    </section>
  );
}

function TrendChart({ daily }: { daily: AnalyticsSummary["daily"] }) {
  const maximum = useMemo(
    () => Math.max(1, ...daily.map((item) => item.pageViews + item.actions)),
    [daily],
  );
  const labelEvery = daily.length <= 7 ? 1 : daily.length <= 30 ? 5 : 15;

  if (!daily.length) {
    return <div className="grid h-[220px] place-items-center text-[12px] text-fg-subtle">暂无趋势数据</div>;
  }

  return (
    <div>
      <div className="flex h-[220px] items-end gap-[2px] border-b border-line px-1 pt-3">
        {daily.map((item) => {
          const pageHeight = (item.pageViews / maximum) * 100;
          const actionHeight = (item.actions / maximum) * 100;
          return (
            <div
              key={item.date}
              className="group relative flex h-full min-w-0 flex-1 flex-col justify-end"
              title={`${item.date} · ${item.visitors} 用户 · ${item.pageViews} 页面 · ${item.actions} 操作`}
            >
              <div className="w-full bg-cardio/70" style={{ height: `${actionHeight}%` }} />
              <div className="w-full bg-brand/85" style={{ height: `${pageHeight}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mt-2 grid text-[9.5px] text-fg-subtle" style={{ gridTemplateColumns: `repeat(${daily.length}, minmax(0, 1fr))` }}>
        {daily.map((item, index) => (
          <span key={item.date} className="truncate text-center">
            {index % labelEvery === 0 || index === daily.length - 1 ? item.date.slice(5) : ""}
          </span>
        ))}
      </div>
      <div className="mt-3 flex gap-4 text-[10.5px] text-fg-muted">
        <span className="flex items-center gap-1.5"><i className="size-2 bg-brand" />页面访问</span>
        <span className="flex items-center gap-1.5"><i className="size-2 bg-cardio" />功能操作</span>
      </div>
    </div>
  );
}

function SimpleTable({
  headers,
  rows,
  empty,
}: {
  headers: string[];
  rows: string[][];
  empty: string;
}) {
  if (!rows.length) return <Empty label={empty} />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-[12px]">
        <thead className="border-y border-line bg-surface-2/60 text-[10.5px] font-medium text-fg-subtle">
          <tr>{headers.map((header) => <th key={header} className="px-4 py-2 font-medium last:text-right [&:nth-last-child(2)]:text-right">{header}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row, index) => (
            <tr key={`${row[0]}-${index}`}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="max-w-[280px] truncate px-4 py-2.5 text-fg-muted first:text-fg last:text-right [&:nth-last-child(2)]:text-right">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Breakdown({ items, empty }: { items: Array<{ label: string; value: number }>; empty: string }) {
  if (!items.length) return <Empty label={empty} />;
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <div className="space-y-3 border-t border-line px-4 py-4">
      {items.map((item) => (
        <div key={item.label} className="grid grid-cols-[minmax(80px,140px)_1fr_auto] items-center gap-3 text-[12px]">
          <span className="truncate text-fg-muted" title={item.label}>{item.label}</span>
          <div className="h-1.5 overflow-hidden bg-surface-2">
            <div className="h-full bg-rest" style={{ width: `${(item.value / max) * 100}%` }} />
          </div>
          <span className="tnum min-w-7 text-right text-fg-subtle">{number.format(item.value)}</span>
        </div>
      ))}
    </div>
  );
}

function RecentSessions({ sessions }: { sessions: AnalyticsSummary["recentSessions"] }) {
  if (!sessions.length) return <Empty label="暂无会话" />;
  return (
    <div className="overflow-x-auto border-t border-line">
      <table className="w-full min-w-[760px] border-collapse text-left text-[11.5px]">
        <thead className="bg-surface-2/60 text-[10.5px] text-fg-subtle">
          <tr>
            {["最后活动", "匿名访客", "会话", "设备", "来源", "页面", "操作"].map((item) => (
              <th key={item} className="px-4 py-2 font-medium last:text-right [&:nth-last-child(2)]:text-right">{item}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {sessions.map((session) => (
            <tr key={session.sessionId} className="text-fg-muted">
              <td className="whitespace-nowrap px-4 py-2.5">{formatDateTime(session.lastSeenAt)}</td>
              <td className="tnum px-4 py-2.5">{session.visitor}</td>
              <td className="tnum px-4 py-2.5">{session.sessionId}</td>
              <td className="px-4 py-2.5">{DEVICE_LABELS[session.device] ?? session.device}</td>
              <td className="max-w-[180px] truncate px-4 py-2.5">{sourceLabel(session.source)}</td>
              <td className="tnum px-4 py-2.5 text-right">{session.pageViews}</td>
              <td className="tnum px-4 py-2.5 text-right">{session.actions}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Empty({ label }: { label: string }) {
  return <div className="grid min-h-[150px] place-items-center border-t border-line text-[12px] text-fg-subtle">{label}</div>;
}

function sourceLabel(source: string): string {
  if (source === "direct") return "直接访问";
  if (source === "internal") return "站内跳转";
  return source;
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}
