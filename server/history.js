const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'history.db');

let db = null;
const memorySessions = [];
let nextMemoryId = 1;

function init() {
  try {
    const { DatabaseSync } = require('node:sqlite');
    fs.mkdirSync(DATA_DIR, { recursive: true });
    db = new DatabaseSync(DB_FILE);
    db.exec(`
      CREATE TABLE IF NOT EXISTS live_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        monitor_id TEXT NOT NULL,
        url TEXT NOT NULL,
        tipo TEXT,
        platform TEXT,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        duration_seconds INTEGER,
        last_seen_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_live_sessions_monitor
        ON live_sessions (monitor_id, ended_at);
    `);
    console.log(`📼 Histórico de lives: SQLite em ${DB_FILE}`);
  } catch (error) {
    db = null;
    console.warn(`📼 Histórico de lives em memória (SQLite indisponível): ${error.message}`);
  }
}

function startSession(monitor, platform, at = new Date()) {
  const iso = at.toISOString();
  const platformName = platform || monitor.platform || 'generic';

  if (db) {
    const open = db
      .prepare(
        'SELECT id FROM live_sessions WHERE monitor_id = ? AND ended_at IS NULL ORDER BY id DESC LIMIT 1'
      )
      .get(monitor.id);

    if (open) {
      db.prepare('UPDATE live_sessions SET last_seen_at = ? WHERE id = ?').run(iso, open.id);
      return Number(open.id);
    }

    const result = db
      .prepare(
        `INSERT INTO live_sessions
          (monitor_id, url, tipo, platform, started_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(monitor.id, monitor.url, monitor.tipo || 'live', platformName, iso, iso);

    return Number(result.lastInsertRowid);
  }

  const open = memorySessions.find(
    (session) => session.monitorId === monitor.id && !session.endedAt
  );
  if (open) {
    open.lastSeenAt = iso;
    return open.id;
  }

  const session = {
    id: nextMemoryId++,
    monitorId: monitor.id,
    url: monitor.url,
    tipo: monitor.tipo || 'live',
    platform: platformName,
    startedAt: iso,
    endedAt: null,
    durationSeconds: null,
    lastSeenAt: iso,
  };
  memorySessions.push(session);
  return session.id;
}

function touchOpenSession(monitorId, at = new Date()) {
  const iso = at.toISOString();

  if (db) {
    db.prepare(
      'UPDATE live_sessions SET last_seen_at = ? WHERE monitor_id = ? AND ended_at IS NULL'
    ).run(iso, monitorId);
    return;
  }

  for (const session of memorySessions) {
    if (session.monitorId === monitorId && !session.endedAt) {
      session.lastSeenAt = iso;
    }
  }
}

function endSession(monitor, at = new Date()) {
  const iso = at.toISOString();

  if (db) {
    const open = db
      .prepare(
        'SELECT id, started_at FROM live_sessions WHERE monitor_id = ? AND ended_at IS NULL ORDER BY id DESC LIMIT 1'
      )
      .get(monitor.id);

    if (!open) return;

    const durationSeconds = Math.max(
      0,
      Math.round((at.getTime() - new Date(open.started_at).getTime()) / 1000)
    );

    db.prepare(
      'UPDATE live_sessions SET ended_at = ?, duration_seconds = ?, last_seen_at = ? WHERE id = ?'
    ).run(iso, durationSeconds, iso, open.id);
    return;
  }

  const open = memorySessions.find(
    (session) => session.monitorId === monitor.id && !session.endedAt
  );
  if (!open) return;

  open.endedAt = iso;
  open.lastSeenAt = iso;
  open.durationSeconds = Math.max(
    0,
    Math.round((at.getTime() - new Date(open.startedAt).getTime()) / 1000)
  );
}

function mapRow(row) {
  return {
    id: Number(row.id),
    monitorId: row.monitor_id,
    url: row.url,
    tipo: row.tipo,
    platform: row.platform,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    durationSeconds:
      row.duration_seconds === null || row.duration_seconds === undefined
        ? null
        : Number(row.duration_seconds),
    lastSeenAt: row.last_seen_at,
  };
}

function listSessions({ monitorId, limit = 100 } = {}) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 100, 300));

  if (db) {
    if (monitorId) {
      return db
        .prepare(
          'SELECT * FROM live_sessions WHERE monitor_id = ? ORDER BY started_at DESC LIMIT ?'
        )
        .all(monitorId, safeLimit)
        .map(mapRow);
    }

    return db
      .prepare('SELECT * FROM live_sessions ORDER BY started_at DESC LIMIT ?')
      .all(safeLimit)
      .map(mapRow);
  }

  let list = memorySessions;
  if (monitorId) {
    list = list.filter((session) => session.monitorId === monitorId);
  }

  return [...list]
    .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
    .slice(0, safeLimit)
    .map((session) => ({ ...session }));
}

function deleteSession(id) {
  const numericId = Number(id);
  if (!Number.isFinite(numericId)) return 0;

  if (db) {
    const result = db.prepare('DELETE FROM live_sessions WHERE id = ?').run(numericId);
    return Number(result.changes) || 0;
  }

  const index = memorySessions.findIndex((session) => session.id === numericId);
  if (index === -1) return 0;
  memorySessions.splice(index, 1);
  return 1;
}

function clearSessions({ monitorId } = {}) {
  if (db) {
    if (monitorId) {
      const result = db
        .prepare('DELETE FROM live_sessions WHERE monitor_id = ?')
        .run(monitorId);
      return Number(result.changes) || 0;
    }
    const result = db.prepare('DELETE FROM live_sessions').run();
    return Number(result.changes) || 0;
  }

  if (monitorId) {
    let removed = 0;
    for (let i = memorySessions.length - 1; i >= 0; i--) {
      if (memorySessions[i].monitorId === monitorId) {
        memorySessions.splice(i, 1);
        removed++;
      }
    }
    return removed;
  }

  const removed = memorySessions.length;
  memorySessions.length = 0;
  return removed;
}

module.exports = {
  startSession,
  touchOpenSession,
  endSession,
  listSessions,
  deleteSession,
  clearSessions,
};
