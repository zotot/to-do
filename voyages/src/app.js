import http from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { advise, alertFor } from "./advice.js";

const HOUR = 3_600_000;
const RETRY = 3 * HOUR;
const MIN_REFRESH = HOUR;
const TYPES = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", png: "image/png", webmanifest: "application/manifest+json" };
const dir = (p) => new URL(p, import.meta.url);
const files = Object.fromEntries(readdirSync(dir("../public")).map((f) => [`/${f}`, readFileSync(dir(`../public/${f}`))]));
const airports = JSON.parse(readFileSync(dir("../data/airports.json"), "utf8"));
const fold = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const index = airports.map((a) => ({ code: a[0], city: a[1], name: a[2], country: a[3], words: fold([a[1], a[4] ?? "", a[2]].join(" ")), cityKey: fold(a[1]) }));
const byCode = new Map(index.map((a) => [a.code, a]));

export function findAirports(query) {
  const q = fold(query.trim());
  if (q.length < 2) return [];
  const score = (a) => (a.code.toLowerCase() === q ? 0 : a.cityKey.startsWith(q) ? 1 : a.words.split(/[\s(-]+/).some((w) => w.startsWith(q)) || a.words.includes(` ${q}`) ? 2 : 9);
  return index.map((a, i) => [score(a), i, a]).filter((x) => x[0] < 9).sort((x, y) => x[0] - y[0] || x[1] - y[1]).slice(0, 8)
    .map(([, , { code, city, name, country }]) => ({ code, city, name, country }));
}

class Refused extends Error {}

export function createApp({ store, source, notify, threshold = 5, now = () => Date.now(), timeZone = "Europe/Paris" }) {
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone }).format(now()); // AAAA-MM-JJ
  const active = () => store.list().filter((t) => t.depart >= today());
  let perMonth = 250;

  // Une fois par jour, ou moins souvent si le quota mensuel ne suffit pas pour tous les voyages.
  const interval = () => Math.max(24, Math.ceil((active().length * 31 * 24) / Math.max(1, perMonth - 10))) * HOUR;

  function view(t) {
    const history = store.history(t.id);
    const { alertState, ...rest } = t;
    return { ...rest, history, today: today(), advice: advise(t, t.latest, history, today()), nextAt: t.checkedAt ? t.checkedAt + interval() : null };
  }

  const running = new Map();
  function refresh(id) {
    if (!running.has(id)) running.set(id, doRefresh(id).finally(() => running.delete(id)));
    return running.get(id);
  }
  async function doRefresh(id) {
    const trip = store.get(id);
    try {
      const result = await source.search(trip);
      if (!store.get(id)) return; // supprimé entre-temps
      store.save(id, now(), today(), result);
    } catch (e) {
      console.error(`Voyage ${id} : ${e.message}`);
      store.fail(id, now(), e.message);
      throw new Refused(e.message);
    }
    const t = store.get(id);
    const { state, alert } = alertFor(t.alertState, view(t).advice, t.latest.price, threshold);
    if (alert && notify) {
      const a = view(t).advice;
      try {
        await notify({
          title: `${t.destinationName} : ${Math.round(t.latest.price)} €`,
          message: `${alert}. ${a.reasons[0] ?? ""}`.trim(),
          url: t.latest.url, tag: `voyage-${id}`,
        });
      } catch (e) {
        console.error(`Notification : ${e.message}`);
        return; // état inchangé : l'alerte repartira au prochain relevé
      }
    }
    store.setAlertState(id, state);
  }

  let ticking = false;
  async function tick() {
    if (!source || ticking) return;
    ticking = true;
    try {
      const due = () => active().filter((t) => now() - t.checkedAt >= interval() && now() - t.triedAt >= RETRY);
      if (!due().length) return;
      const account = await source.account().catch(() => null); // gratuit, ne compte pas dans le quota
      if (account?.perMonth) perMonth = account.perMonth;
      if (account?.left === 0) return console.error("Quota SerpApi épuisé : relevés suspendus.");
      for (const t of due().sort((a, b) => a.checkedAt - b.checkedAt)) await refresh(t.id).catch(() => {});
    } finally { ticking = false; }
  }

  function readTrip(b) {
    const need = (ok, message) => { if (!ok) throw new Refused(message); };
    const int = (v, min, max, message) => { const n = Number(v); need(Number.isInteger(n) && n >= min && n <= max, message); return n; };
    const day = (v) => /^\d{4}-\d\d-\d\d$/.test(v ?? "") && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
    const from = byCode.get(b.origin), to = byCode.get(b.destination);
    need(from, "Choisissez l'aéroport de départ dans la liste.");
    need(to, "Choisissez la destination dans la liste.");
    need(!from.code.split(",").some((c) => to.code.split(",").includes(c)), "Le départ et la destination sont identiques.");
    need(day(b.depart) && b.depart > today(), "La date de départ doit être dans le futur.");
    need(!b.back || (day(b.back) && b.back >= b.depart), "Le retour doit être après le départ.");
    const adults = int(b.adults ?? 1, 1, 9, "Indiquez entre 1 et 9 adultes.");
    return {
      created: today(), origin: from.code, originName: from.city, destination: to.code, destinationName: to.city,
      depart: b.depart, back: b.back || null, adults,
      children: int(b.children ?? 0, 0, 9 - adults, "9 voyageurs au maximum."),
      stops: b.stops === null || b.stops === "" ? null : int(b.stops ?? 1, 0, 2, "Nombre d'escales incorrect."),
      maxHours: b.maxHours ? int(b.maxHours, 1, 72, "Durée maximum : entre 1 et 72 heures.") : null,
      target: readTarget(b.target),
    };
  }
  function readTarget(v) {
    if (v === null || v === undefined || v === "") return null;
    if (!(Number(v) > 0)) throw new Refused("Le budget doit être un montant positif.");
    return Number(v);
  }

  async function body(req) {
    // Un formulaire d'un autre site ne peut pas envoyer du JSON sans l'accord du navigateur.
    if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) throw new Refused("Requête refusée.");
    let text = "";
    for await (const chunk of req) { text += chunk; if (text.length > 10_000) throw new Refused("Requête trop longue."); }
    try { return JSON.parse(text || "{}"); } catch { throw new Refused("Requête illisible."); }
  }

  async function api(req, url) {
    const [, , kind, id, action] = url.pathname.split("/");
    const route = `${req.method} ${kind}${id ? "/id" : ""}${action ? `/${action}` : ""}`;
    const input = req.method === "GET" ? null : await body(req);
    if (route === "GET airports") return findAirports(url.searchParams.get("q") ?? "");
    if (route === "GET status") return { source: Boolean(source), notify: Boolean(notify), today: today(), account: await source?.account().catch((e) => ({ error: e.message })) };
    if (route === "GET trips") return store.list().map(view);
    if (route === "POST trips") {
      const tripId = store.add(readTrip(input));
      if (source) await refresh(tripId).catch(() => {}); // l'erreur est affichée sur le voyage
      return view(store.get(tripId));
    }
    if (route === "POST notify-test") {
      if (!notify) throw new Refused("Home Assistant n'est pas configuré.");
      await notify({ title: "Voyages", message: "Les notifications fonctionnent.", tag: "voyage-test" });
      return { ok: true };
    }
    const trip = /^\d+$/.test(id ?? "") && store.get(Number(id));
    if (!trip) return undefined;
    if (route === "DELETE trips/id") { store.remove(trip.id); return { ok: true }; }
    if (route === "PUT trips/id") { store.setTarget(trip.id, readTarget(input.target)); return view(store.get(trip.id)); }
    if (route === "POST trips/id/refresh") {
      if (!source) throw new Refused("Ajoutez votre clé SerpApi dans le fichier .env.");
      if (now() - trip.checkedAt < MIN_REFRESH) throw new Refused("Ce prix date de moins d'une heure.");
      await refresh(trip.id);
      return view(store.get(trip.id));
    }
    return undefined;
  }

  const server = http.createServer(async (req, res) => {
    const send = (status, type, content) => res.writeHead(status, {
      "content-type": `${type}; charset=utf-8`, "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-cache",
      "content-security-policy": "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'",
    }).end(content);
    const json = (status, data) => send(status, "application/json", JSON.stringify(data));
    try {
      const url = new URL(req.url, "http://local");
      if (url.pathname.startsWith("/api/")) {
        const data = await api(req, url);
        return data === undefined ? json(404, { error: "Introuvable." }) : json(200, data);
      }
      const path = url.pathname === "/" ? "/index.html" : url.pathname;
      if (req.method !== "GET" || !Object.hasOwn(files, path)) return send(404, "text/plain", "Introuvable.");
      send(200, TYPES[path.split(".").pop()] ?? "application/octet-stream", files[path]);
    } catch (e) {
      if (e instanceof Refused) return json(400, { error: e.message });
      console.error(e);
      json(500, { error: "Erreur interne." });
    }
  });
  return { server, tick, view, refresh };
}
