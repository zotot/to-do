import test from "node:test";
import assert from "node:assert/strict";
import { parseAmount, parseProduct, parseRates } from "../extension/src/lib/parse.js";
import { DAY, addPoint, alertFor, bestSeries, change, stats, toEur } from "../extension/src/lib/history.js";
import { asinFrom } from "../extension/src/lib/stores.js";
import { core, form, page, ship } from "./fixtures.js";

const A = "B000000001";
const parse = (body, cur = "EUR") => parseProduct(page({ body }), A, cur);

test("montants dans tous les formats européens", () => {
  for (const [s, n] of [["1.299,00 €", 1299], ["£1,299.00", 1299], ["1 299,00 €", 1299], ["1\u202f299,5 €", 1299.5],
    ["1 299 kr", 1299], ["€12.99", 12.99], ["2.499 €", 2499], ["129,99 zł", 129.99], ["12,", 12], ["", null], ["GRATUITE", null]]) {
    assert.equal(parseAmount(s), n, s);
  }
});

test("prix lu dans le formulaire d'achat, avec sa devise", () => {
  const r = parse(form("39.99", "GBP") + ship("£4.99"), "EUR");
  assert.deepEqual([r.status, r.price, r.currency, r.shipping, r.title], ["ok", 39.99, "GBP", 4.99, "Casque & micro"]);
});

test("prix affiché : le prix barré est ignoré, le prix à payer prime", () => {
  const strike = `<span class="a-price a-text-price" data-a-strike="true"><span class="a-offscreen">99,99 €</span></span>`;
  const pay = `<span class="a-price aok-align-center priceToPay"><span class="a-offscreen"> </span><span aria-hidden="true"><span class="a-price-whole">1.059<span class="a-price-decimal">,</span></span><span class="a-price-fraction">90</span><span class="a-price-symbol">€</span></span></span>`;
  assert.equal(parse(core(strike + pay)).price, 1059.9);
  assert.equal(parse(core(strike)).status, "unavailable");
});

test("livraison gratuite, payante ou inconnue", () => {
  assert.equal(parse(form(10, "EUR") + ship("GRATUITE")).shipping, 0);
  assert.equal(parse(form(10, "EUR") + ship("KOSTENLOSE")).shipping, 0);
  assert.equal(parse(form(10, "EUR") + ship("3,99&nbsp;€")).shipping, 3.99);
  assert.equal(parse(form(10, "EUR")).shipping, null);
});

test("cas sans prix exploitable", () => {
  assert.equal(parse(`<div id="outOfStock"></div>` + form(10, "EUR")).status, "unavailable");
  assert.equal(parse(`<div id="usedOnlyBuybox"></div>` + form(10, "EUR")).status, "used");
  assert.equal(parseProduct(page({ asin: "B0AUTRE000", body: form(10, "EUR") }), A, "EUR").status, "variant");
  assert.equal(parseProduct(`<form action="/errors/validateCaptcha">`, A, "EUR").status, "captcha");
  assert.equal(parseProduct("<html></html>", A, "EUR").status, "error");
});

test("taux de change", () => {
  const r = parseRates(`<Cube currency='GBP' rate='0.80'/><Cube currency='PLN' rate='4.0'/>`);
  assert.equal(toEur(40, "GBP", r), 50);
  assert.equal(toEur(40, "SEK", r), null);
});

test("un point seulement quand le prix change", () => {
  let p = addPoint([], 1, null);
  assert.equal(p.length, 0);
  p = addPoint(p, 2, 10, "EUR"); p = addPoint(p, 3, 10, "EUR"); p = addPoint(p, 4, 12, "EUR"); p = addPoint(p, 5, null); p = addPoint(p, 6, null);
  assert.deepEqual(p, [[2, 10, "EUR"], [4, 12, "EUR"], [5, null, null]]);
});

test("meilleur prix, hausse, baisse et statistiques", () => {
  const now = 100 * DAY;
  const best = bestSeries([[[10 * DAY, 100], [80 * DAY, 120]], [[50 * DAY, 90], [90 * DAY, null]]]);
  assert.deepEqual(best, [[10 * DAY, 100], [50 * DAY, 90], [90 * DAY, 120]]);
  assert.equal(change(best, 30, now).diff, 30);
  assert.equal(change(best, 7, now).diff, 0);
  assert.equal(change(best, 365, now).from, 100);
  const s = stats(best, now);
  assert.equal(s.min.price, 90);
  assert.equal(s.max.price, 120);
  assert.equal(s.avg, 97.78); // (100×40 + 90×40 + 120×10) / 90
});

test("alertes au-delà du seuil, dans les deux sens", () => {
  const s = { threshold: 5, notifyDrop: true, notifyRise: true };
  assert.equal(alertFor(100, 96, s), null);
  assert.equal(alertFor(100, 94, s).kind, "drop");
  assert.equal(alertFor(100, 106, s).kind, "rise");
  assert.equal(alertFor(100, 106, { ...s, notifyRise: false }), null);
  assert.equal(alertFor(null, 50, s), null);
});

test("ASIN depuis un lien", () => {
  assert.equal(asinFrom("https://www.amazon.fr/Nom-produit/dp/B09B8V1LZ3/ref=sr_1_1?x=1"), "B09B8V1LZ3");
  assert.equal(asinFrom("https://www.amazon.de/gp/product/B09B8V1LZ3"), "B09B8V1LZ3");
  assert.equal(asinFrom("b09b8v1lz3"), "B09B8V1LZ3");
  assert.equal(asinFrom("https://www.amazon.fr/s?k=casque"), null);
});
