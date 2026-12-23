// Charge l'extension dans Chromium ; tous les domaines Amazon et la BCE pointent vers un faux serveur local.
// SHOTS=/dossier enregistre des captures d'écran.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs"), https = require("node:https"), os = require("node:os"), path = require("node:path");

const A = "B000000001", B = "B000000002", DAY = 86_400_000;
const EXT = path.resolve(__dirname, "../extension");
const shots = process.env.SHOTS;

(async () => {
  const { page, form, ship } = await import("./fixtures.js");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "px-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost",
    "-keyout", `${tmp}/k.pem`, "-out", `${tmp}/c.pem`], { stdio: "ignore" });

  const world = {
    "www.amazon.fr": () => form(199.99, "EUR") + ship("GRATUITE"),
    "www.amazon.de": () => form(169.9, "EUR") + ship("6,50 €"),
    "www.amazon.it": () => form(174, "EUR"),
    "www.amazon.es": () => `<div id="outOfStock"></div>`,
    "www.amazon.co.uk": () => form(160, "GBP") + ship("£8.00"),
  };
  const hits = {}, broken = new Set(), keepa = [];
  const server = https.createServer({ key: fs.readFileSync(`${tmp}/k.pem`), cert: fs.readFileSync(`${tmp}/c.pem`) }, (req, res) => {
    const host = req.headers.host.split(":")[0];
    const asin = req.url.match(/\/dp\/(\w{10})/)?.[1];
    hits[host] = (hits[host] ?? 0) + 1;
    res.setHeader("content-type", "text/html; charset=utf-8");
    if (host.includes("keepa")) {
      keepa.push({ query: Object.fromEntries(new URL(req.url, "https://x").searchParams), cookie: req.headers.cookie, referer: req.headers.referer });
      if (broken.has(host)) { res.statusCode = 500; return res.end(); }
      res.setHeader("content-type", "image/png");
      return res.end(req.url.includes(B) ? Buffer.alloc(5168) : fs.readFileSync(process.env.KEEPA_PNG ?? `${EXT}/icons/128.png`));
    }
    if (host.includes("ecb")) return res.end(`<Cube currency='GBP' rate='0.8'/>`);
    if (!asin) return res.end("<html><body>Accueil</body></html>");
    if (host === "www.amazon.nl") return res.end(`<form action="/errors/validateCaptcha"></form>`);
    if (broken.has(host)) return res.end("<html></html>");
    if (!world[host]) { res.statusCode = 404; return res.end("404"); }
    res.end(page({ asin, title: asin === A ? "Casque sans fil à réduction de bruit" : "Machine à café", body: world[host]() }));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));

  const ctx = await chromium.launchPersistentContext(`${tmp}/profile`, {
    channel: "chromium", viewport: { width: 1200, height: 900 }, deviceScaleFactor: shots ? 2 : 1, locale: "fr-FR",
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--no-proxy-server", "--ignore-certificate-errors",
      `--host-resolver-rules=MAP *.amazon.* 127.0.0.1:${server.address().port}, MAP graph.keepa.com 127.0.0.1:${server.address().port}, MAP www.ecb.europa.eu 127.0.0.1:${server.address().port}`],
  });
  try {
    const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
    const id = sw.url().split("/")[2];
    const errors = [];
    const dash = await ctx.newPage();
    dash.on("pageerror", (e) => errors.push(e.message));
    dash.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await dash.goto(`chrome-extension://${id}/src/dashboard.html`);
    const call = (type, data = {}) => dash.evaluate(([t, d]) => PX.send(t, d), [type, data]);
    const stored = (asin) => dash.evaluate(async (k) => (await chrome.storage.local.get(k))[k], `p:${asin}`);

    const until = async (test) => {
      for (const end = Date.now() + 40_000; !(await test());) {
        assert.ok(Date.now() < end, "délai dépassé");
        await new Promise((r) => setTimeout(r, 200));
      }
    };

    // Comparaison depuis le tableau de bord
    await dash.locator("#settings summary").click();
    await dash.getByLabel("Royaume-Uni").check();
    await dash.getByRole("button", { name: "Enregistrer les réglages" }).click();
    await dash.getByText("Réglages enregistrés.").waitFor();
    await dash.locator("#settings summary").first().click();
    await dash.fill("#url", `https://www.amazon.fr/Casque/dp/${A}/ref=x`);
    await dash.getByRole("button", { name: "Suivre ce produit" }).click();
    await dash.getByText("Produit ajouté au suivi.").waitFor();
    let v = await call("view", { asin: A });
    const by = Object.fromEntries(v.offers.map((o) => [o.store, o]));
    assert.equal(v.offers[0].store, "it"); // 174 < 169,90 + 6,50
    assert.equal(by.de.total, 176.4);
    assert.equal(by.uk.total, 210); // (160 + 8) / 0,8
    assert.deepEqual([by.es.status, by.be.status, by.nl.status], ["unavailable", "missing", "captcha"]);
    assert.equal(v.current, 169.9);

    // Dès le premier relevé, la courbe est visible (et pas un trait de longueur nulle au bord droit)
    if (shots) await dash.screenshot({ path: `${shots}/premier-releve.png`, fullPage: true });
    const width = await dash.locator(".chart svg path").first().evaluate((p) => p.getBBox().width);
    assert.ok(width > 100, `courbe invisible : ${width} px`);

    const first = () => dash.locator(".keepa, .own, .offers").evaluateAll((l) => l.map((e) => e.classList[0]).join());
    assert.equal(await first(), "keepa,offers,own"); // rien à montrer encore : Keepa d'abord

    // Historique Keepa : bon pays, bonne période, rien d'autre que la référence du produit
    await dash.locator(".keepa img").waitFor();
    assert.ok(await dash.locator(".keepa img").evaluate((i) => i.decode().then(() => i.naturalWidth > 0)));
    assert.deepEqual([keepa.length, keepa[0].query.asin, keepa[0].query.domain, keepa[0].query.range], [1, A, "fr", "90"]);
    assert.deepEqual([keepa[0].cookie, keepa[0].referer], [undefined, undefined]);
    await dash.getByRole("button", { name: "1 an" }).click();
    await dash.getByLabel("Comparer avec un pays").selectOption("uk");
    await dash.getByText("Amazon Royaume-Uni, d'après Keepa").waitFor();
    await until(() => keepa.at(-1).query.domain === "co.uk" && keepa.at(-1).query.range === "365");
    assert.equal(await call("keepa", { asin: B, store: "fr", days: 90 }), null); // pas d'historique
    assert.equal(await call("keepa", { asin: A, store: "be", days: 90 }), null); // pays non couvert
    broken.add("graph.keepa.com");
    await dash.getByRole("button", { name: "30 j" }).click();
    await dash.getByText("Keepa ne répond pas. Réessayez plus tard.").waitFor();
    broken.clear();
    const { settings } = await call("settings");
    await call("settings", { value: { ...settings, keepa: false } });
    const asked = keepa.length;
    assert.equal(await call("keepa", { asin: A, store: "de", days: 90 }), null);
    assert.equal(keepa.length, asked);
    await call("settings", { value: settings });

    // Le pays qui demande un captcha est mis en pause
    const nl = hits["www.amazon.nl"];
    await call("refresh", { asin: B });
    assert.equal(hits["www.amazon.nl"], nl);

    // Hausse, baisse, panne : l'historique et les alertes suivent
    await sw.evaluate(() => { self.sent = []; chrome.notifications.create = (i, o) => self.sent.push(o.title); });
    world["www.amazon.de"] = () => form(139.9, "EUR");
    await call("refresh", { asin: A, force: true });
    world["www.amazon.de"] = () => form(189.9, "EUR");
    await call("refresh", { asin: A, force: true });
    await call("target", { asin: A, target: 175 });
    const p = await stored(A);
    assert.deepEqual(p.history.de.map((x) => x[1]), [169.9, 139.9, 189.9]);
    const sent = await sw.evaluate(() => self.sent);
    assert.equal(sent.length, 3);
    assert.match(sent[0], /▼ Baisse de 18 % : 139,90/);
    assert.match(sent[1], /▲ Hausse de 24 % : 174,00/);
    assert.match(sent[2], /Prix cible atteint/);

    // Page illisible : le dernier prix connu est conservé, sans fausse variation
    broken.add("www.amazon.de");
    v = await call("refresh", { asin: A, force: true });
    const de = v.offers.find((o) => o.store === "de");
    assert.deepEqual([de.status, de.eur, v.series.de.length], ["error", 189.9, 3]);
    broken.clear();

    // Le tableau de bord resté ouvert suit les relevés faits en arrière-plan, sans rechargement
    world["www.amazon.de"] = () => form(120, "EUR");
    await call("refresh", { asin: A, force: true });
    await dash.locator(".headline b", { hasText: "120,00" }).waitFor({ timeout: 5000 });
    world["www.amazon.de"] = () => form(189.9, "EUR");
    await dash.getByRole("button", { name: "Tout actualiser" }).click();
    await dash.getByText("Tous les prix suivis sont à jour.").waitFor();
    await dash.locator(".headline b", { hasText: "174,00" }).waitFor({ timeout: 5000 });

    // Relevé automatique : l'alarme traite le produit en retard
    await sw.evaluate(async (k) => {
      const p = (await chrome.storage.local.get(k))[k]; p.checkedAt = 1; await chrome.storage.local.set({ [k]: p });
      chrome.alarms.onAlarm.dispatch({ name: "tick" });
    }, `p:${A}`);
    await until(async () => (await stored(A)).checkedAt > 1);

    // Sauvegarde puis restauration
    const backup = await call("export");
    await call("remove", { asin: A });
    assert.equal(await stored(A), undefined);
    assert.equal(await call("import", { data: backup }), 2);
    assert.equal((await stored(A)).history.de.length >= 3, true);
    await assert.rejects(call("import", { data: { foo: 1 } }), /sauvegarde/);

    // Historique de démonstration sur 4 mois, pour vérifier l'affichage
    world["www.amazon.de"] = () => form(169.9, "EUR") + ship("6,50 €");
    await dash.evaluate(async ([a, b, day]) => {
      const now = Date.now(), mk = (l) => l.map(([d, x]) => [now - d * day, x, x === null ? null : "EUR"]);
      const g = async (k) => (await chrome.storage.local.get(k))[k];
      const p = await g(`p:${a}`), q = await g(`p:${b}`);
      p.history = { fr: mk([[120, 229], [75, 209.99], [40, 219.99], [12, 199.99]]), de: mk([[120, 215], [82, 189], [60, 159.9], [45, 199], [20, 184.9], [5, 169.9]]),
        it: mk([[110, 220], [66, 195], [33, null], [25, 189], [8, 174]]), es: mk([[118, 212], [30, null]]) };
      q.history = { fr: mk([[60, 150], [20, 169.9]]), de: mk([[60, 139], [15, 169.9]]) };
      q.tracked = true; p.target = 150; p.checkedAt = 0;
      await chrome.storage.local.set({ [`p:${a}`]: p, [`p:${b}`]: q });
    }, [A, B, DAY]);
    await dash.reload();
    const row = dash.locator(".item .row", { hasText: "Casque" });
    await row.waitFor();
    if (await row.getAttribute("aria-expanded") === "false") await row.click();
    await dash.getByLabel("Comparer avec un pays").selectOption("fr");
    await dash.locator(".chart svg").hover({ position: { x: 250, y: 80 } });
    assert.equal(await first(), "own,offers,keepa");
    assert.match(await dash.locator(".tip").innerText(), /Meilleur prix Europe[\s\S]*Amazon France/);
    if (shots) await dash.screenshot({ path: `${shots}/dashboard.png`, fullPage: true });
    await dash.setViewportSize({ width: 390, height: 800 });
    assert.equal(await dash.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (shots) await dash.screenshot({ path: `${shots}/mobile.png` });

    // Panneau sur la page Amazon, puis changement de variante sans rechargement
    const shop = await ctx.newPage();
    shop.on("pageerror", (e) => errors.push(e.message));
    await shop.goto(`https://www.amazon.fr/dp/${A}`);
    await shop.waitForTimeout(2500);
    assert.equal(await shop.evaluate(() => document.body.lastElementChild.tagName), "DIV");
    if (shots) await shop.screenshot({ path: `${shots}/panneau.png` });
    const C = "B000000003";
    await shop.evaluate((c) => history.pushState({}, "", `/dp/${c}`), C);
    await until(async () => (await stored(C))?.checkedAt > 0);

    assert.deepEqual(errors, []);
    console.log("E2E OK");
  } finally {
    await ctx.close();
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
