"use client";

/**
 * 全局数据 store。
 *
 * 用 Context + useReducer，够用且没有额外依赖。
 * 每次 dispatch 后同步落盘 localStorage。
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from "react";
import { clearData, loadData, saveData } from "./storage";
import {
  clearAnalyticsIdentity,
  trackAnalyticsEvent,
  type AnalyticsEventType,
} from "./analytics";
import { EMPTY_DATA, type AppData } from "./types";
import type {
  CardioLog,
  ISODate,
  PeriodLog,
  PlannedSession,
  Profile,
  Readiness,
  StrengthLog,
  WorkoutLog,
  WorkoutTemplate,
} from "./types";

export type Action =
  | { type: "hydrate"; data: AppData }
  | { type: "setProfile"; profile: Profile }
  | { type: "addPeriod"; period: PeriodLog }
  | { type: "updatePeriod"; period: PeriodLog }
  | { type: "removePeriod"; id: string }
  | { type: "setSessions"; sessions: PlannedSession[] }
  | { type: "upsertSession"; session: PlannedSession }
  | { type: "removeSession"; id: string }
  | { type: "addLog"; log: WorkoutLog }
  | { type: "updateLog"; log: WorkoutLog }
  | { type: "removeLog"; id: string }
  | { type: "setReadiness"; readiness: Readiness }
  | { type: "addTemplate"; template: WorkoutTemplate }
  | { type: "removeTemplate"; id: string }
  | { type: "setTheme"; theme: AppData["theme"] }
  | { type: "setAnalyticsEnabled"; enabled: boolean }
  | { type: "replaceAll"; data: AppData }
  | { type: "reset" };

function reducer(state: AppData, action: Action): AppData {
  switch (action.type) {
    case "hydrate":
    case "replaceAll":
      return action.data;

    case "setProfile":
      return { ...state, profile: action.profile };

    case "addPeriod":
      return { ...state, periods: [...state.periods, action.period] };

    case "updatePeriod":
      return {
        ...state,
        periods: state.periods.map((p) =>
          p.id === action.period.id ? action.period : p,
        ),
      };

    case "removePeriod":
      return {
        ...state,
        periods: state.periods.filter((p) => p.id !== action.id),
      };

    case "setSessions":
      return { ...state, sessions: action.sessions };

    case "upsertSession": {
      const exists = state.sessions.some((s) => s.id === action.session.id);
      const sessions = exists
        ? state.sessions.map((s) =>
            s.id === action.session.id ? action.session : s,
          )
        : [...state.sessions, action.session];
      return {
        ...state,
        sessions: sessions.sort((a, b) => (a.date < b.date ? -1 : 1)),
      };
    }

    case "removeSession":
      return {
        ...state,
        sessions: state.sessions.filter((s) => s.id !== action.id),
      };

    case "addLog":
      return { ...state, logs: [...state.logs, action.log] };

    case "updateLog":
      return {
        ...state,
        logs: state.logs.map((l) => (l.id === action.log.id ? action.log : l)),
      };

    case "removeLog":
      return { ...state, logs: state.logs.filter((l) => l.id !== action.id) };

    case "setReadiness": {
      const rest = state.readiness.filter(
        (r) => r.date !== action.readiness.date,
      );
      return { ...state, readiness: [...rest, action.readiness] };
    }

    case "addTemplate":
      return { ...state, templates: [...state.templates, action.template] };

    case "removeTemplate":
      return {
        ...state,
        templates: state.templates.filter((t) => t.id !== action.id),
      };

    case "setTheme":
      return { ...state, theme: action.theme };

    case "setAnalyticsEnabled":
      return { ...state, analyticsEnabled: action.enabled };

    case "reset":
      return { ...EMPTY_DATA };

    default:
      return state;
  }
}

interface StoreValue {
  data: AppData;
  dispatch: (a: Action) => void;
  /** hydrate 完成前为 false，用于避免服务端/客户端首屏闪烁 */
  ready: boolean;
  /** localStorage 写入失败（隐私模式 / 配额满） */
  storageBlocked: boolean;
  wipe: () => void;
  track: (eventType: AnalyticsEventType) => void;
}

/**
 * ready 和 storageBlocked 跟数据放在同一个 reducer 里，
 * 这样 effect 只需要 dispatch，不用在 effect 体内直接 setState。
 */
interface StoreState {
  data: AppData;
  ready: boolean;
  storageBlocked: boolean;
}

type StoreAction =
  | Action
  | { type: "__ready"; data: AppData }
  | { type: "__storage"; blocked: boolean };

function storeReducer(state: StoreState, action: StoreAction): StoreState {
  if (action.type === "__ready") {
    return { ...state, data: action.data, ready: true };
  }
  if (action.type === "__storage") {
    return state.storageBlocked === action.blocked
      ? state
      : { ...state, storageBlocked: action.blocked };
  }
  const data = reducer(state.data, action);
  return data === state.data ? state : { ...state, data };
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, rawDispatch] = useReducer(storeReducer, {
    data: EMPTY_DATA,
    ready: false,
    storageBlocked: false,
  });
  const { data, ready, storageBlocked } = state;

  useEffect(() => {
    rawDispatch({ type: "__ready", data: loadData() });
  }, []);

  // hydrate 之后才落盘，否则会用空数据覆盖掉已存的内容
  useEffect(() => {
    if (!ready) return;
    rawDispatch({ type: "__storage", blocked: !saveData(data) });
  }, [data, ready]);

  const track = useCallback(
    (eventType: AnalyticsEventType) => {
      if (ready && data.analyticsEnabled) trackAnalyticsEvent(eventType);
    },
    [data.analyticsEnabled, ready],
  );

  const dispatch = useCallback(
    (a: Action) => {
      if (ready && data.analyticsEnabled) {
        if (a.type === "setProfile" && !data.profile) {
          trackAnalyticsEvent("onboarding_completed");
        } else if (a.type === "addLog") {
          trackAnalyticsEvent("workout_logged");
        } else if (a.type === "setReadiness") {
          trackAnalyticsEvent("readiness_saved");
        }
      }
      if (a.type === "setAnalyticsEnabled" && !a.enabled) {
        clearAnalyticsIdentity();
      }
      rawDispatch(a);
    },
    [data.analyticsEnabled, data.profile, ready],
  );

  const wipe = useCallback(() => {
    clearData();
    clearAnalyticsIdentity();
    rawDispatch({ type: "reset" });
  }, []);

  const value = useMemo(
    () => ({ data, dispatch, ready, storageBlocked, wipe, track }),
    [data, dispatch, ready, storageBlocked, track, wipe],
  );

  return (
    <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
  );
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore 必须在 StoreProvider 内使用");
  return ctx;
}

/** profile 一定存在的场景（引导之后）用这个，省掉到处判空。 */
export function useProfile(): Profile {
  const { data } = useStore();
  if (!data.profile) throw new Error("profile 尚未初始化");
  return data.profile;
}

export function useLogsOn(date: ISODate): WorkoutLog[] {
  const { data } = useStore();
  return useMemo(
    () => data.logs.filter((l) => l.date === date),
    [data.logs, date],
  );
}

export function useReadinessOn(date: ISODate): Readiness | null {
  const { data } = useStore();
  return useMemo(
    () => data.readiness.find((r) => r.date === date) ?? null,
    [data.readiness, date],
  );
}

export function isStrengthLog(l: WorkoutLog): l is StrengthLog {
  return l.type === "strength";
}

export function isCardioLog(l: WorkoutLog): l is CardioLog {
  return l.type === "cardio";
}

export function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}
