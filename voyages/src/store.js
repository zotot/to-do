import { DatabaseSync } from "node:sqlite";

export function openStore(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS trips (
      id INTEGER PRIMARY KEY, created TEXT NOT NULL,
      origin TEXT NOT NULL, origin_name TEXT NOT NULL, destination TEXT NOT NULL, destination_name TEXT NOT NULL,
      depart TEXT NOT NULL, back TEXT, adults INTEGER NOT NULL, children INTEGER NOT NULL,
      stops INTEGER, max_hours INTEGER, target REAL,
      checked_at INTEGER NOT NULL DEFAULT 0, tried_at INTEGER NOT NULL DEFAULT 0, error TEXT, latest TEXT, alert_state TEXT
    );
    CREATE TABLE IF NOT EXISTS prices (
      trip INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      day TEXT NOT NULL, price REAL NOT NULL, own INTEGER NOT NULL,
      PRIMARY KEY (trip, day)
    );`);
  const trip = (r) => r && {
    id: r.id, created: r.created, origin: r.origin, originName: r.origin_name, destination: r.destination, destinationName: r.destination_name,
    depart: r.depart, back: r.back, adults: r.adults, children: r.children, stops: r.stops, maxHours: r.max_hours, target: r.target,
    checkedAt: r.checked_at, triedAt: r.tried_at, error: r.error,
    latest: r.latest && JSON.parse(r.latest), alertState: r.alert_state && JSON.parse(r.alert_state),
  };
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  return {
    list: () => db.prepare("SELECT * FROM trips ORDER BY depart").all().map(trip),
    get: (id) => trip(db.prepare("SELECT * FROM trips WHERE id = ?").get(id)),
    add: (t) => Number(run(`INSERT INTO trips (created, origin, origin_name, destination, destination_name, depart, back, adults, children, stops, max_hours, target)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, t.created, t.origin, t.originName, t.destination, t.destinationName, t.depart, t.back, t.adults, t.children, t.stops, t.maxHours, t.target).lastInsertRowid),
    remove: (id) => run("DELETE FROM trips WHERE id = ?", id),
    setTarget: (id, target) => run("UPDATE trips SET target = ? WHERE id = ?", target, id),
    setAlertState: (id, state) => run("UPDATE trips SET alert_state = ? WHERE id = ?", JSON.stringify(state), id),
    fail: (id, now, error) => run("UPDATE trips SET tried_at = ?, error = ? WHERE id = ?", now, error, id),
    history: (id) => db.prepare("SELECT day, price FROM prices WHERE trip = ? ORDER BY day").all(id).map((r) => [r.day, r.price]),
    save(id, now, today, { past, ...latest }) {
      db.exec("BEGIN");
      try {
        run("UPDATE trips SET checked_at = ?, tried_at = ?, error = NULL, latest = ? WHERE id = ?", now, now, JSON.stringify(latest), id);
        // L'historique Google complète les jours sans relevé ; il ne remplace jamais un relevé à nous.
        for (const [day, price] of past) {
          if (day < today) run("INSERT INTO prices VALUES (?,?,?,0) ON CONFLICT DO NOTHING", id, day, price);
        }
        if (latest.price) run("INSERT INTO prices VALUES (?,?,?,1) ON CONFLICT DO UPDATE SET price = excluded.price, own = 1", id, today, latest.price);
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
    },
    close: () => db.close(),
  };
}
