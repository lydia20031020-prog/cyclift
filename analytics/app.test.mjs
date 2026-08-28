import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AnalyticsInputError,
  createAnalyticsStore,
  validateEvent,
} from "./app.mjs";

function event(overrides = {}) {
  return {
    eventId: "event-0000000000000001",
    eventType: "page_view",
    visitorId: "visitor-00000000000001",
    sessionId: "session-00000000000001",
    path: "/",
    source: "direct",
    device: "desktop",
    language: "zh-CN",
    ...overrides,
  };
}

test("只接受固定匿名字段和事件类型", () => {
  assert.equal(validateEvent(event()).eventType, "page_view");
  assert.throws(
    () => validateEvent(event({ note: "不应上传" })),
    AnalyticsInputError,
  );
  assert.throws(
    () => validateEvent(event({ eventType: "period_saved" })),
    AnalyticsInputError,
  );
  assert.throws(
    () => validateEvent(event({ device: "watch" })),
    AnalyticsInputError,
  );
});

test("写入事件、按 eventId 去重并生成汇总", () => {
  const store = createAnalyticsStore({ dbPath: ":memory:" });
  try {
    assert.deepEqual(store.record(event()), { accepted: true, duplicate: false });
    assert.deepEqual(store.record(event()), { accepted: false, duplicate: true });
    store.record(event({
      eventId: "event-0000000000000002",
      eventType: "workout_logged",
    }));
    store.record(event({
      eventId: "event-0000000000000003",
      visitorId: "visitor-00000000000002",
      sessionId: "session-00000000000002",
      path: "/calendar/",
      device: "mobile",
      source: "example.com",
    }));

    const summary = store.adminSummary(7);
    assert.equal(summary.totals.visitors, 2);
    assert.equal(summary.totals.sessions, 2);
    assert.equal(summary.totals.pageViews, 2);
    assert.equal(summary.totals.actions, 1);
    assert.equal(summary.totals.newVisitors, 2);
    assert.equal(summary.pages[0].views, 1);
    assert.equal(summary.events[0].type, "workout_logged");
    assert.equal(summary.recentSessions.length, 2);
  } finally {
    store.close();
  }
});

test("CSV 只导出匿名事件字段", () => {
  const store = createAnalyticsStore({ dbPath: ":memory:" });
  try {
    store.record(event());
    const csv = store.exportCsv(30);
    assert.match(csv, /"event_type"/);
    assert.match(csv, /"visitor_id"/);
    assert.match(csv, /"page_view"/);
    assert.doesNotMatch(csv, /note|period|weight|readiness_score/);
  } finally {
    store.close();
  }
});
