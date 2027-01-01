// Lance le vrai serveur face à un faux SerpApi et un faux Home Assistant, puis l'utilise dans Chromium.
// SHOTS=/dossier enregistre des captures.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs"), http = require("node:http"), os = require("node:os"), path = require("node:path");

const DAY = 86_400_000, shots = process.env.SHOTS;
const day = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const ROUTES = {
  LIS: { price: 148, range: [165, 260], minutes: 155, wave: (i) => 205 + Math.round(Math.sin(i / 6) * 28) - (i > 54 ? 45 : 0) },
  NRT: { price: 1180, range: [780, 1020], minutes: 840, wave: (i) => 890 + Math.round(i * 4.5) + (i % 9 < 3 ? 35 : 0) },
};
const listen = (s) => new Promise((r) => s.listen(0, "127.0.0.1", () => r(s.address().port)));

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "voyages-")), notes = [], queries = [];
  const fake = http.createServer((req, res) => {
    const q = new URL(req.url, "http://x").searchParams;
    if (req.url.startsWith("/api/services/notify/mobile_app_test")) {
      let b = ""; req.on("data", (c) => { b += c; }).on("end", () => { notes.push({ auth: req.headers.authorization, ...JSON.parse(b) }); res.end("[]"); });
      return;
    }
    if (req.url.startsWith("/account")) return res.end(JSON.stringify({ searches_per_month: 250, total_searches_left: 214 }));
    queries.push(Object.fromEntries(q));
    const to = q.get("arrival_id").split(",").includes("NRT") ? "NRT" : q.get("arrival_id"), r = ROUTES[to];
    if (!r) { res.statusCode = 400; return res.end(JSON.stringify({ error: "Google Flights hasn't returned any results for this query." })); }
    const offer = (extra, legs, airline) => ({ price: r.price + extra, total_duration: r.minutes + legs * 95, flights: Array.from({ length: legs + 1 }, () => ({ airline, departure_airport: { id: "ORY", time: `${q.get("outbound_date")} 07:10` }, arrival_airport: { id: to, time: `${q.get("outbound_date")} 08:45` } })) });
    res.end(JSON.stringify({
      best_flights: [offer(0, 0, "Transavia"), offer(21, 0, "TAP")], other_flights: [offer(34, 1, "Vueling")],
      price_insights: { lowest_price: r.price, price_level: "low", typical_price_range: r.range, price_history: Array.from({ length: 60 }, (_, i) => [(Date.now() - (60 - i) * DAY) / 1000, r.wave(i)]) },
      search_metadata: { google_flights_url: "https://www.google.com/travel/flights?q=test" },
    }));
  });
  const fakeUrl = `http://127.0.0.1:${await listen(fake)}`;
  const probe = http.createServer(); const port = await listen(probe); await new Promise((r) => probe.close(r));
  const server = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "src/server.js"], {
    cwd: path.resolve(__dirname, ".."), stdio: "inherit",
    env: { ...process.env, PORT: port, DATA_DIR: tmp, SERPAPI_KEY: "test", SERPAPI_URL: fakeUrl, HA_URL: fakeUrl, HA_TOKEN: "jeton", HA_SERVICE: "notify.mobile_app_test" },
  });
  const browser = await chromium.launch({ args: ["--no-proxy-server"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shots ? 2 : 1, locale: "fr-FR" });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    const url = `http://127.0.0.1:${port}/`;
    for (let i = 0; i < 50 && !(await fetch(url).catch(() => null)); i++) await new Promise((r) => setTimeout(r, 100));
    await page.goto(url);
    await page.getByText("Où partez-vous ?").waitFor();

    const add = async (from, to, leave, back, more = async () => {}) => {
      await page.getByRole("button", { name: "Ajouter un voyage" }).click();
      for (const [label, text] of [["Départ", from], ["Destination", to]]) {
        const box = page.getByRole("combobox", { name: label });
        await box.pressSequentially(text);
        await box.press("Enter"); // trop tôt ou non, ne doit jamais choisir une autre ville
        if (!await box.evaluate((e) => e.dataset.code)) { await page.getByRole("option").first().waitFor(); await box.press("Enter"); }
      }
      await page.getByLabel("Aller", { exact: true }).fill(leave);
      if (back) await page.getByLabel("Retour").fill(back);
      await more();
      await page.getByRole("button", { name: "Suivre ce voyage" }).click();
      await page.locator("dialog").waitFor({ state: "hidden" });
    };
    await add("paris", "lisbon", day(64), day(71), async () => {
      await page.getByLabel("Adultes").fill("2");
      if (shots) await page.screenshot({ path: `${shots}/v-formulaire.png` });
    });
    const lis = page.locator(".trip", { hasText: "Paris → Lisbonne" });
    await lis.getByText("Achetez maintenant").waitFor();
    assert.match(await lis.locator(".price").innerText(), /148 €\s*▼ −30 %/);
    assert.equal(await lis.locator(".chart text", { hasText: "€" }).count(), 3); // échelle des prix
    assert.deepEqual([queries[0].departure_id, queries[0].stops, queries[0].adults, queries[0].type], ["CDG,ORY,BVA", "2", "2", "1"]);
    assert.deepEqual([notes.length, notes[0].auth, notes[0].title], [1, "Bearer jeton", "Lisbonne : 148 €"]);

    await add("lyon", "tokyo", day(150), day(165));
    const tyo = page.locator(".trip", { hasText: "Lyon → Tokyo" });
    await tyo.getByText("Attendez", { exact: true }).waitFor();
    await tyo.getByText("Pourquoi ce conseil").click();
    await tyo.getByText(/Prix habituel pour ce trajet/).waitFor();
    await add("nice", "oslo", day(30));
    await page.locator(".trip", { hasText: "Nice → Oslo" }).getByText("Aucun vol trouvé").waitFor();
    assert.equal(notes.length, 1);

    await lis.locator(".chart svg").hover({ position: { x: 200, y: 60 } });
    assert.match(await lis.locator(".tip").innerText(), /€ le/);
    await lis.getByText("Vols les moins chers").click();
    await lis.getByText("Transavia").waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (shots) await page.screenshot({ path: `${shots}/v-mobile.png`, fullPage: true });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.reload(); await lis.waitFor();
    if (shots) await page.screenshot({ path: `${shots}/v-sombre.png` });

    await page.getByRole("button", { name: "Tester la notification" }).click();
    await page.getByText("Envoyée.").waitFor();
    page.on("dialog", (d) => d.accept());
    await page.locator(".trip", { hasText: "Nice → Oslo" }).getByRole("button", { name: "Supprimer" }).click();
    await page.locator(".trip", { hasText: "Nice → Oslo" }).waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
    console.log("E2E OK");
  } finally {
    await browser.close(); server.kill(); fake.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
