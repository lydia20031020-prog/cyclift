import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const EVENT_TYPES = new Set([
  "page_view",
  "onboarding_completed",
  "workout_logged",
  "readiness_saved",
  "schedule_generated",
  "backup_exported",
  "backup_imported",
]);

const EVENT_FIELDS = new Set([
  "eventId",
  "eventType",
  "visitorId",
  "sessionId",
  "path",
  "source",
  "device",
  "language",
]);
const IDENTIFIER_RE = /^[A-Za-z0-9_-]{16,80}$/;
const PATH_RE = /^\/[A-Za-z0-9_~!$&'()*+,;=:@%/?#.-]{0,199}$/;
const SOURCE_RE = /^(?:direct|internal|[A-Za-z0-9](?:[A-Za-z0-9.-]{0,98}[A-Za-z0-9])?)$/;
const LANGUAGE_RE = /^(?:unknown|[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8}){0,2})$/;
const DEVICES = new Set(["mobile", "tablet", "desktop"]);

export class AnalyticsInputError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "AnalyticsInputError";
    this.statusCode = statusCode;
  }
}

function requiredText(value, re, name) {
  if (typeof value !== "string" || !re.test(value)) {
    throw new AnalyticsInputError(`${name} 格式无效`);
  }
  return value;
}

export function validateEvent(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AnalyticsInputError("请求内容必须是对象");
  }
  const unexpected = Object.keys(payload).find((key) => !EVENT_FIELDS.has(key));
  if (unexpected) throw new AnalyticsInputError(`不支持字段 ${unexpected}`);
  const missing = [...EVENT_FIELDS].find((key) => !(key in payload));
  if (missing) throw new AnalyticsInputError(`缺少字段 ${missing}`);

  if (typeof payload.eventType !== "string" || !EVENT_TYPES.has(payload.eventType)) {
    throw new AnalyticsInputError("eventType 格式无效");
  }
  if (typeof payload.device !== "string" || !DEVICES.has(payload.device)) {
    throw new AnalyticsInputError("device 格式无效");
  }

  return {
    eventId: requiredText(payload.eventId, IDENTIFIER_RE, "eventId"),
    eventType: payload.eventType,
    visitorId: requiredText(payload.visitorId, IDENTIFIER_RE, "visitorId"),
    sessionId: requiredText(payload.sessionId, IDENTIFIER_RE, "sessionId"),
    path: requiredText(payload.path, PATH_RE, "path"),
    source: requiredText(payload.source, SOURCE_RE, "source").toLowerCase(),
    device: payload.device,
    language: requiredText(payload.language, LANGUAGE_RE, "language"),
  };
}

function round(value, digits = 1) {
  const scale = 10 ** digits;
  return Math.round((Number(value) || 0) * scale) / scale;
}

function csvCell(value) {
  const content = value == null ? "" : String(value);
  return `"${content.replaceAll('"', '""')}"`;
}

function shanghaiDate(offsetDays = 0) {
  const date = new Date(Date.now() + 8 * 60 * 60 * 1000);
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function range(days) {
  const normalizedDays = [7, 30, 90].includes(days) ? days : 30;
  const startDate = shanghaiDate(-(normalizedDays - 1));
  return {
    days: normalizedDays,
    startDate,
    endDate: shanghaiDate(),
    cutoff: new Date(`${startDate}T00:00:00+08:00`).toISOString(),
  };
}

function datesBetween(startDate, endDate) {
  const dates = [];
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (cursor <= end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export function createAnalyticsStore({ dbPath }) {
  if (!dbPath) throw new Error("dbPath is required");
  if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL UNIQUE,
      event_type TEXT NOT NULL CHECK (event_type IN (
        'page_view', 'onboarding_completed', 'workout_logged',
        'readiness_saved', 'schedule_generated', 'backup_exported',
        'backup_imported'
      )),
      visitor_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      path TEXT NOT NULL,
      source TEXT NOT NULL,
      device TEXT NOT NULL CHECK (device IN ('mobile', 'tablet', 'desktop')),
      language TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE INDEX IF NOT EXISTS events_created_at_idx ON events(created_at);
    CREATE INDEX IF NOT EXISTS events_type_created_at_idx ON events(event_type, created_at);
    CREATE INDEX IF NOT EXISTS events_visitor_idx ON events(visitor_id, created_at);
    CREATE INDEX IF NOT EXISTS events_session_idx ON events(session_id, created_at);
  `);

  const insert = db.prepare(`
    INSERT OR IGNORE INTO events (
      event_id, event_type, visitor_id, session_id,
      path, source, device, language
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  function record(payload) {
    const event = validateEvent(payload);
    const result = insert.run(
      event.eventId,
      event.eventType,
      event.visitorId,
      event.sessionId,
      event.path,
      event.source,
      event.device,
      event.language,
    );
    return { accepted: result.changes === 1, duplicate: result.changes === 0 };
  }

  function adminSummary(days = 30) {
    const selected = range(days);
    const totalsRow = db.prepare(`
      SELECT
        COUNT(DISTINCT visitor_id) AS visitors,
        COUNT(DISTINCT session_id) AS sessions,
        SUM(event_type = 'page_view') AS page_views,
        SUM(event_type <> 'page_view') AS actions
      FROM events
      WHERE created_at >= ?
    `).get(selected.cutoff);

    const newRow = db.prepare(`
      SELECT COUNT(*) AS visitors FROM (
        SELECT visitor_id
        FROM events
        GROUP BY visitor_id
        HAVING MIN(created_at) >= ?
      )
    `).get(selected.cutoff);

    const dailyRows = db.prepare(`
      SELECT
        date(created_at, '+8 hours') AS date,
        COUNT(DISTINCT visitor_id) AS visitors,
        SUM(event_type = 'page_view') AS page_views,
        SUM(event_type <> 'page_view') AS actions
      FROM events
      WHERE created_at >= ?
      GROUP BY date(created_at, '+8 hours')
      ORDER BY date
    `).all(selected.cutoff);
    const dailyMap = new Map(dailyRows.map((row) => [row.date, row]));
    const daily = datesBetween(selected.startDate, selected.endDate).map((date) => {
      const row = dailyMap.get(date);
      return {
        date,
        visitors: Number(row?.visitors) || 0,
        pageViews: Number(row?.page_views) || 0,
        actions: Number(row?.actions) || 0,
      };
    });

    const pages = db.prepare(`
      SELECT path, COUNT(*) AS views, COUNT(DISTINCT visitor_id) AS visitors
      FROM events
      WHERE created_at >= ? AND event_type = 'page_view'
      GROUP BY path
      ORDER BY views DESC, path
      LIMIT 12
    `).all(selected.cutoff).map((row) => ({
      path: row.path,
      views: Number(row.views),
      visitors: Number(row.visitors),
    }));

    const events = db.prepare(`
      SELECT event_type AS type, COUNT(*) AS count, COUNT(DISTINCT visitor_id) AS visitors
      FROM events
      WHERE created_at >= ? AND event_type <> 'page_view'
      GROUP BY event_type
      ORDER BY count DESC, event_type
    `).all(selected.cutoff).map((row) => ({
      type: row.type,
      count: Number(row.count),
      visitors: Number(row.visitors),
    }));

    const devices = db.prepare(`
      SELECT device, COUNT(DISTINCT session_id) AS sessions
      FROM events
      WHERE created_at >= ?
      GROUP BY device
      ORDER BY sessions DESC, device
    `).all(selected.cutoff).map((row) => ({
      device: row.device,
      sessions: Number(row.sessions),
    }));

    const sources = db.prepare(`
      SELECT source, COUNT(DISTINCT session_id) AS sessions
      FROM events
      WHERE created_at >= ?
      GROUP BY source
      ORDER BY sessions DESC, source
      LIMIT 12
    `).all(selected.cutoff).map((row) => ({
      source: row.source,
      sessions: Number(row.sessions),
    }));

    const recentSessions = db.prepare(`
      SELECT
        session_id AS session_id,
        substr(visitor_id, 1, 8) AS visitor,
        MIN(created_at) AS started_at,
        MAX(created_at) AS last_seen_at,
        SUM(event_type = 'page_view') AS page_views,
        SUM(event_type <> 'page_view') AS actions,
        MAX(device) AS device,
        MAX(source) AS source
      FROM events
      WHERE created_at >= ?
      GROUP BY session_id
      ORDER BY last_seen_at DESC
      LIMIT 20
    `).all(selected.cutoff).map((row) => ({
      sessionId: String(row.session_id).slice(0, 8),
      visitor: row.visitor,
      startedAt: row.started_at,
      lastSeenAt: row.last_seen_at,
      pageViews: Number(row.page_views),
      actions: Number(row.actions),
      device: row.device,
      source: row.source,
    }));

    const visitors = Number(totalsRow.visitors) || 0;
    const sessions = Number(totalsRow.sessions) || 0;
    const pageViews = Number(totalsRow.page_views) || 0;
    const newVisitors = Number(newRow.visitors) || 0;

    return {
      periodDays: selected.days,
      generatedAt: new Date().toISOString(),
      totals: {
        visitors,
        sessions,
        pageViews,
        actions: Number(totalsRow.actions) || 0,
        newVisitors,
        returningVisitors: Math.max(0, visitors - newVisitors),
        pagesPerSession: sessions ? round(pageViews / sessions, 2) : 0,
      },
      daily,
      pages,
      events,
      devices,
      sources,
      recentSessions,
    };
  }

  function exportCsv(days = 30) {
    const selected = range(days);
    const rows = db.prepare(`
      SELECT created_at, event_type, visitor_id, session_id,
             path, source, device, language
      FROM events
      WHERE created_at >= ?
      ORDER BY created_at DESC, id DESC
    `).all(selected.cutoff);
    const header = [
      "created_at",
      "event_type",
      "visitor_id",
      "session_id",
      "path",
      "source",
      "device",
      "language",
    ];
    const body = rows.map((row) =>
      header.map((key) => csvCell(row[key])).join(","),
    );
    return `\uFEFF${header.map(csvCell).join(",")}\r\n${body.join("\r\n")}`;
  }

  return {
    record,
    adminSummary,
    exportCsv,
    close: () => db.close(),
    database: db,
  };
}
