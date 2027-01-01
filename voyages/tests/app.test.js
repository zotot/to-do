import test from "node:test";
import assert from "node:assert/strict";
import { addDays, advise, alertFor } from "../src/advice.js";
import { createSource, parseResult, searchParams } from "../src/flights.js";
import { createApp, findAirports } from "../src/app.js";
import { openStore } from "../src/store.js";

const TODAY = "2027-01-01";
const at = (n) => addDays(TODAY, n);
const range = { low: 200, high: 320, level: "typical", duration: 120 };
const flat = (p, n = 40) => Array.from({ length: n }, (_, i) => [at(i - n), p]);
const ask = (days, price, { history = flat(price), target = null, ...extra } = {}) =>
  advise({ depart: at(days), target }, { ...range, price, ...extra }, history, TODAY);

test("conseil d'achat", () => {
  assert.equal(ask(60, 190).verdict, "buy"); // sous la fourchette
  assert.equal(ask(200, 190).verdict, "buy"); // même très tôt
  assert.equal(ask(60, 400).verdict, "wait"); // élevé, il reste du temps
  assert.equal(ask(20, 400).verdict, "buy"); // élevé, mais trop tard pour attendre
  assert.equal(ask(20, 400).title, "Achetez, sans trop attendre");
  assert.equal(ask(150, 260).verdict, "wait"); // normal et tôt
  assert.equal(ask(60, 300).verdict, "wait");
  assert.equal(ask(60, 230).verdict, "buy"); // bas de la fourchette, dans la fenêtre
  assert.equal(ask(60, 300, { history: flat(260) }).verdict, "buy"); // monte vite
  assert.equal(ask(150, 300, { target: 310 }).verdict, "buy"); // budget atteint
  assert.equal(ask(40, 300).verdict, "wait");
  assert.equal(ask(40, 300, { duration: 700 }).verdict, "buy"); // long-courrier : limite à 49 jours
  assert.equal(ask(-1, 300).verdict, "past");
  assert.equal(ask(60, null).verdict, "unknown");
});

test("sans prix habituel, le conseil ne s'invente pas", () => {
  const none = { low: null, high: null, level: null };
  assert.equal(ask(60, 300, { ...none, history: flat(300, 3) }).verdict, "unknown");
  assert.equal(ask(60, 300, { ...none, history: flat(300, 3) }).confidence, "faible");
  const a = ask(60, 200, { ...none, history: flat(300) });
  assert.deepEqual([a.verdict, a.gap, a.confidence], ["buy", -33, "moyenne"]);
});

test("alertes : une par changement, sans répétition", () => {
  const buy = { verdict: "buy", title: "Achetez maintenant", gap: -10 }, wait = { verdict: "wait", gap: 0 };
  let r = alertFor(null, wait, 300, 5);
  assert.equal(r.alert, null);
  r = alertFor(r.state, wait, 290, 5); assert.equal(r.alert, null);
  r = alertFor(r.state, wait, 280, 5); assert.equal(r.alert, "Baisse de 7 %"); // écart cumulé depuis 300
  r = alertFor(r.state, wait, 300, 5); assert.equal(r.alert, "Hausse de 7 %");
  r = alertFor(r.state, buy, 299, 5); assert.equal(r.alert, "Achetez maintenant");
  r = alertFor(r.state, buy, 298, 5); assert.equal(r.alert, null);
  r = alertFor(r.state, { ...buy, gap: -35 }, 200, 5); assert.match(r.alert, /Bonne affaire : -35 %/);
  r = alertFor(r.state, { ...buy, gap: -35 }, 200, 5); assert.equal(r.alert, null);
});

const flight = (price, legs = 1) => ({
  price, total_duration: 130 * legs,
  flights: Array.from({ length: legs }, () => ({ airline: "Air Test", departure_airport: { id: "CDG", time: "2027-03-02 10:10" }, arrival_airport: { id: "LIS", time: "2027-03-02 12:20" } })),
});
const reply = (price) => ({
  best_flights: [flight(price + 50)], other_flights: [flight(price, 2), { flights: [] }, { ...flight(1), price: undefined }],
  price_insights: { lowest_price: price, price_level: "typical", typical_price_range: [200, 320], price_history: [[Date.parse("2026-12-30") / 1000, 280], [Date.parse("2026-12-31") / 1000, 285], [1]] },
  search_metadata: { google_flights_url: "https://www.google.com/travel/flights?x=1" },
});

test("lecture de la réponse SerpApi", () => {
  const r = parseResult(reply(250));
  assert.deepEqual([r.price, r.offers.length, r.offers[0].stops, r.low, r.high, r.past.length], [250, 2, 1, 200, 320, 2]);
  assert.equal(parseResult({}).price, null);
  assert.equal(parseResult({ search_metadata: { google_flights_url: "javascript:alert(1)" } }).url, null);
  const p = searchParams({ origin: "CDG", destination: "LIS", depart: "2027-03-02", back: null, adults: 2, children: 1, stops: 0, maxHours: 5 });
  assert.deepEqual([p.type, p.stops, p.max_duration, "return_date" in p], [2, 1, 300, false]);
  assert.equal(searchParams({ stops: null }).stops, 0);
});

test("la clé n'apparaît jamais dans une erreur", async () => {
  const s = createSource({ key: "SECRET", base: "http://127.0.0.1:1" });
  await assert.rejects(s.search({ stops: 1 }), (e) => !e.message.includes("SECRET"));
});

test("aéroports en français, sans accents", () => {
  assert.equal(findAirports("londres")[0].code.startsWith("LHR,"), true);
  assert.equal(findAirports("cdg")[0].code, "CDG");
  assert.equal(findAirports("lisbon")[0].code, "LIS");
  assert.equal(findAirports("geneve")[0].code, "GVA");
  for (const [q, code] of [["lyon", "LYS"], ["marseille", "MRS"], ["ile maurice", "MRU"], ["maldives", "MLE"], ["djerba", "DJE"], ["fes", "FEZ"], ["crete", "HER"]]) {
    assert.ok(findAirports(q).some((a) => a.code === code), q);
  }
  assert.equal(findAirports("p").length, 0);
});

test("parcours complet par l'API", async (t) => {
  let clock = Date.parse("2027-01-01T09:00:00Z"), price = 300, fail = false, searches = 0, left = 200;
  const sent = [];
  let haDown = true;
  const store = openStore(":memory:");
  const app = createApp({
    store, now: () => clock, notify: async (n) => { if (haDown) throw new Error("panne"); sent.push(n); },
    source: {
      search: async () => { searches++; if (fail) throw new Error("SerpApi ne répond pas."); return parseResult(reply(price)); },
      account: async () => ({ perMonth: 250, left }),
    },
  });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  t.after(() => { app.server.close(); store.close(); });
  t.mock.method(console, "error", () => {});
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (method, path, data, headers = { "content-type": "application/json" }) => {
    const r = await fetch(base + path, { method, headers, body: data && JSON.stringify(data) });
    return { status: r.status, data: await r.json() };
  };
  const trip = { origin: "CDG,ORY,BVA", destination: "LIS", depart: "2027-03-02", back: "2027-03-09", adults: 2, children: 0, stops: 1 };

  for (const bad of [{ origin: "XXXX" }, { destination: "ORY" }, { depart: "2026-12-01" }, { depart: "2027-02-31" }, { back: "2027-03-01" }, { adults: 0 }, { adults: 5, children: 5 }, { target: -4 }]) {
    assert.equal((await call("POST", "/api/trips", { ...trip, ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await call("POST", "/api/trips", trip, { "content-type": "text/plain" })).status, 400);
  assert.equal(searches, 0);

  const { data: v } = await call("POST", "/api/trips", trip);
  assert.deepEqual([v.originName, v.destinationName, v.latest.price, v.advice.verdict], ["Paris", "Lisbonne", 300, "wait"]);
  assert.deepEqual(v.history, [["2026-12-30", 280], ["2026-12-31", 285], ["2027-01-01", 300]]);
  assert.equal((await call("POST", `/api/trips/${v.id}/refresh`, {})).status, 400); // trop tôt

  await app.tick(); assert.equal(searches, 1); // pas avant 24 h
  clock += 25 * 3_600_000; price = 190;
  await app.tick();
  assert.equal(searches, 2);
  assert.equal(sent.length, 0); // Home Assistant en panne : l'alerte n'est pas perdue
  haDown = false; clock += 2 * 3_600_000;
  assert.equal((await call("POST", `/api/trips/${v.id}/refresh`, {})).status, 200);
  assert.deepEqual([sent.length, sent[0].title], [1, "Lisbonne : 190 €"]);
  assert.match(sent[0].message, /Achetez maintenant/);

  // Panne : dernier prix gardé, erreur affichée, nouvel essai après 3 h
  clock += 25 * 3_600_000; fail = true;
  await app.tick(); await app.tick();
  assert.equal(searches, 4);
  let [w] = (await call("GET", "/api/trips")).data;
  assert.deepEqual([w.latest.price, w.error], [190, "SerpApi ne répond pas."]);
  clock += 4 * 3_600_000; fail = false; left = 0;
  await app.tick(); assert.equal(searches, 4); // quota épuisé
  left = 10; await app.tick(); assert.equal(searches, 5);
  [w] = (await call("GET", "/api/trips")).data;
  assert.equal(w.error, null);

  assert.equal((await call("PUT", `/api/trips/${v.id}`, { target: 180 })).data.target, 180);
  assert.equal((await fetch(`${base}/`)).status, 200);
  assert.equal((await fetch(`${base}/../src/server.js`)).status, 404);
  assert.equal((await call("DELETE", `/api/trips/${v.id}`, {})).status, 200);
  assert.deepEqual((await call("GET", "/api/trips")).data, []);
  assert.equal((await call("GET", "/api/trips/99")).status, 404);
});
