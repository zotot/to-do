const $ = (id) => document.getElementById(id);
const DAY = 86_400_000;
const euros = (n) => `${Math.round(n).toLocaleString("fr-FR")} €`;
const date = (d, o = { day: "numeric", month: "short" }) => new Date(d).toLocaleDateString("fr-FR", { timeZone: "UTC", ...o });
const duration = (m) => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
const open = new Map(); // sections dépliées, gardées entre deux affichages

async function api(method, path, data) {
  let res;
  try {
    res = await fetch(`/api/${path}`, { method, ...(method !== "GET" && { headers: { "content-type": "application/json" }, body: JSON.stringify(data ?? {}) }) });
  } catch { throw new Error("Le serveur ne répond pas."); }
  const json = await res.json();
  if (!res.ok) throw new Error(json.error);
  return json;
}

function h(tag, props = {}, ...children) {
  const el = ["svg", "path", "line", "text", "rect", "circle"].includes(tag) ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style") Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

function chart(t) {
  const W = innerWidth < 600 ? 360 : 680, H = 220, L = 52, R = 12, T = 12, B = 26;
  const pts = t.history.map(([d, p]) => [Date.parse(d), p]);
  const from = Math.min(pts[0][0], Date.parse(t.today) - DAY), to = Date.parse(t.today);
  const { low, high } = t.latest ?? {};
  const vals = [...pts.map((p) => p[1]), ...(low && high ? [low, high] : [])];
  const pad = Math.max(...vals) * 0.05, lo = Math.max(0, Math.min(...vals) - pad), hi = Math.max(...vals) + pad;
  const x = (d) => L + ((d - from) / (to - from)) * (W - L - R), y = (p) => T + (1 - (p - lo) / (hi - lo)) * (H - T - B);
  let d = "";
  pts.forEach(([day, p], i) => { d += `${i ? "V" : `M${x(day)},`}${y(p)}H${x(pts[i + 1]?.[0] ?? to)}`; });
  const cross = h("line", { y1: T, y2: H - B, stroke: "var(--ink2)", visibility: "hidden" });
  const tip = h("div", { class: "tip", hidden: true });
  const svg = h("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", tabindex: 0, "aria-label": `Évolution du prix du ${date(from)} au ${date(to)}, de ${euros(Math.min(...pts.map((p) => p[1])))} à ${euros(Math.max(...pts.map((p) => p[1])))}` },
    low && high && h("rect", { x: L, width: W - L - R, y: y(high), height: Math.max(2, y(low) - y(high)), fill: "var(--band)" }),
    [0.1, 0.5, 0.9].map((k) => { const v = lo + (hi - lo) * k; return [h("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: "var(--line)" }), h("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, euros(v))]; }),
    h("text", { x: L, y: H - 7 }, date(from)), h("text", { x: W - R, y: H - 7, "text-anchor": "end" }, "Aujourd'hui"),
    h("path", { d, fill: "none", stroke: "var(--blue)", "stroke-width": 2, "stroke-linejoin": "round" }),
    h("circle", { cx: x(to), cy: y(pts.at(-1)[1]), r: 4, fill: "var(--blue)" }), cross);
  let index = pts.length - 1;
  const show = (i) => {
    index = Math.max(0, Math.min(pts.length - 1, i));
    const [day, p] = pts[index], px = x(day);
    cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.setAttribute("visibility", "visible");
    tip.hidden = false; tip.replaceChildren(h("b", {}, euros(p)), ` le ${date(day)}`);
    Object.assign(tip.style, px > W / 2 ? { right: `${(1 - px / W) * 100 + 2}%`, left: "auto" } : { left: `${(px / W) * 100 + 2}%`, right: "auto" });
  };
  const hide = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); };
  svg.addEventListener("pointermove", (e) => {
    const r = svg.getBoundingClientRect(), day = from + ((((e.clientX - r.left) / r.width) * W - L) / (W - L - R)) * (to - from);
    show(pts.findLastIndex((p) => p[0] <= day));
  });
  svg.addEventListener("pointerleave", hide); svg.addEventListener("blur", hide);
  svg.addEventListener("keydown", (e) => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (s) { e.preventDefault(); show(index + s); } });
  return h("div", {}, h("div", { class: "chart" }, svg, tip), low && high && h("p", { class: "muted" }, h("span", { class: "key" }), `Prix habituel : ${euros(low)} à ${euros(high)}`));
}

function buyWindow(t) {
  const start = Date.parse(t.today), end = Date.parse(t.depart), at = (d) => Math.max(0, Math.min(100, ((Date.parse(d) - start) / (end - start)) * 100));
  const { from, to } = t.advice.window, a = at(from), b = at(to);
  const text = t.today > to ? "La période la plus favorable est passée."
    : t.today >= from ? `Période souvent la plus favorable : maintenant, jusqu'au ${date(to, { day: "numeric", month: "long" })}.`
      : `Période souvent la plus favorable : du ${date(from, { day: "numeric", month: "long" })} au ${date(to, { day: "numeric", month: "long" })}.`;
  return h("div", { class: "window" }, h("p", { class: "muted", style: { margin: "0 0 6px" } }, text),
    h("div", { class: "track", "aria-hidden": "true" }, t.today <= to && h("span", { class: "best", style: { left: `${a}%`, width: `${b - a}%` } })),
    h("div", { class: "ends muted" }, h("span", {}, "Aujourd'hui"), h("span", {}, `Départ, ${date(t.depart)}`)));
}

function section(t, name, title, content) {
  const key = `${t.id}:${name}`;
  return h("details", { open: open.get(key), ontoggle: (e) => open.set(key, e.target.open) }, h("summary", {}, title), content);
}

function card(t) {
  const a = t.advice, error = h("p", { class: "error", role: "alert" }, t.error ? `Dernier relevé échoué : ${t.error}` : "");
  const act = async (e, fn) => {
    e.target.disabled = true;
    try { await fn(); await load(); } catch (err) { error.textContent = err.message; e.target.disabled = false; }
  };
  const people = `${t.adults + t.children} voyageur${t.adults + t.children > 1 ? "s" : ""}`;
  const stops = t.stops === null ? "toutes escales" : t.stops === 0 ? "direct" : `${t.stops} escale${t.stops > 1 ? "s" : ""} max.`;
  const year = { day: "numeric", month: "short", year: "numeric" };
  return h("article", { class: "trip" },
    h("div", { class: "top" },
      h("div", {}, h("h2", {}, `${t.originName} → ${t.destinationName}`),
        h("div", { class: "muted" }, t.back ? `Du ${date(t.depart)} au ${date(t.back, year)}` : `Aller simple le ${date(t.depart, year)}`),
        h("div", { class: "muted" }, `${people}, ${stops}`)),
      t.latest?.price && h("div", { class: "price" }, h("b", {}, euros(t.latest.price)),
        a.gap !== null && h("span", { class: `gap ${a.gap < 0 ? "down" : a.gap > 0 ? "up" : ""}` }, a.gap === 0 ? "au prix normal" : `${a.gap < 0 ? "▼ −" : "▲ +"}${Math.abs(a.gap)} % vs prix normal`),
        t.adults + t.children > 1 && h("div", { class: "muted" }, "prix total"))),
    t.checkedAt ? h("div", { class: `verdict ${a.verdict}` }, h("strong", {}, a.title), a.reasons[0] && h("p", {}, a.reasons[0]))
      : h("div", { class: "verdict" }, h("strong", {}, "En attente du premier relevé")),
    a.days > 0 && t.latest?.price && buyWindow(t),
    error,
    t.history.length > 0 && section(t, "chart", "Évolution du prix", chart(t)),
    t.checkedAt > 0 && a.reasons.length > 1 && section(t, "why", "Pourquoi ce conseil", h("div", {}, h("ul", {}, a.reasons.map((r) => h("li", {}, r))),
      h("p", { class: "muted" }, `Fiabilité ${a.confidence}. C'est une estimation : personne ne connaît le prix de demain.`))),
    t.latest?.offers.length > 0 && section(t, "offers", "Vols les moins chers", h("table", {}, h("tbody", {}, t.latest.offers.map((o) =>
      h("tr", {}, h("td", {}, o.airlines, h("div", { class: "muted" }, `Aller ${o.from} ${o.leave.slice(11)} → ${o.to} ${o.arrive.slice(11)}${o.duration ? `, ${duration(o.duration)}` : ""}, ${o.stops ? `${o.stops} escale${o.stops > 1 ? "s" : ""}` : "direct"}`)),
        h("td", {}, euros(o.price))))))),
    h("div", { class: "actions" },
      t.latest?.url && a.verdict !== "past" && h("a", { class: "button main", href: t.latest.url, target: "_blank", rel: "noreferrer" }, "Voir sur Google Flights"),
      a.verdict !== "past" && h("button", { onclick: (e) => act(e, () => api("POST", `trips/${t.id}/refresh`)) }, "Actualiser"),
      h("button", { onclick: (e) => confirm(`Supprimer ${t.originName} → ${t.destinationName} et son historique ?`) && act(e, () => api("DELETE", `trips/${t.id}`)) }, "Supprimer")),
    t.checkedAt > 0 && h("p", { class: "muted", style: { marginBottom: 0 } }, `Relevé le ${new Date(t.checkedAt).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}.`));
}

async function load() {
  const trips = (await api("GET", "trips")).sort((a, b) => (a.advice.verdict === "past") - (b.advice.verdict === "past"));
  $("trips").replaceChildren(...(trips.length ? trips.map(card) : [h("div", { class: "trip empty" }, h("h2", {}, "Où partez-vous ?"), h("p", { class: "muted" }, "Ajoutez un trajet et vos dates. Vous saurez s'il faut acheter maintenant ou attendre."))]));
}

async function loadStatus() {
  const s = await api("GET", "status");
  const notice = !s.source ? "Aucun prix ne peut être relevé : ajoutez votre clé SerpApi dans le fichier .env, puis redémarrez." : s.account?.error ?? (s.account?.left === 0 ? "Quota de recherches épuisé : les relevés reprendront à son renouvellement." : "");
  $("notice").textContent = notice; $("notice").hidden = !notice;
  const message = h("span", {});
  $("status").replaceChildren(s.account?.left >= 0 ? `${s.account.left} recherches restantes ce mois-ci. ` : "", s.notify ? "" : "Notifications non configurées.",
    s.notify && h("button", { onclick: async () => { try { await api("POST", "notify-test"); message.textContent = " Envoyée."; } catch (e) { message.textContent = ` ${e.message}`; } } }, "Tester la notification"), message);
}

/* Choix d'un aéroport : liste de suggestions au clavier ou au doigt */
function airportInput(input) {
  const list = h("ul", { class: "options", role: "listbox", id: `${input.name}-options`, hidden: true });
  input.after(list);
  for (const [k, v] of Object.entries({ role: "combobox", "aria-expanded": "false", "aria-controls": list.id, "aria-autocomplete": "list" })) input.setAttribute(k, v);
  let items = [], active = -1, turn = 0;
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
  const choose = (a) => { input.value = `${a.city} (${a.code.includes(",") ? "tous" : a.code})`; input.dataset.code = a.code; close(); };
  const mark = (i) => { active = i; [...list.children].forEach((li, n) => li.setAttribute("aria-selected", String(n === i))); list.children[i]?.scrollIntoView({ block: "nearest" }); };
  input.addEventListener("input", async () => {
    delete input.dataset.code;
    items = []; close(); // jamais de suggestion périmée : elle ferait choisir la mauvaise ville
    const mine = ++turn, found = await api("GET", `airports?q=${encodeURIComponent(input.value)}`).catch(() => []);
    if (mine !== turn) return;
    items = found;
    list.replaceChildren(...items.map((a) => h("li", { role: "option", onpointerdown: (e) => { e.preventDefault(); choose(a); } },
      `${a.city} `, h("span", { class: "muted" }, `${a.code.replaceAll(",", ", ")}, ${a.name}, ${a.country}`))));
    list.hidden = !items.length; input.setAttribute("aria-expanded", String(items.length > 0));
    if (items.length) mark(0);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !input.dataset.code && list.hidden) return e.preventDefault(); // suggestions pas encore arrivées
    if (list.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); mark((active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length); }
    else if (e.key === "Enter") { e.preventDefault(); choose(items[active]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
  });
  input.addEventListener("blur", () => { if (!list.hidden && items[active]) choose(items[active]); });
}

const form = $("form");
airportInput(form.origin); airportInput(form.destination);
$("open").addEventListener("click", () => { $("form-error").textContent = ""; $("dialog").showModal(); });
$("cancel").addEventListener("click", () => $("dialog").close());
form.depart.addEventListener("change", () => { form.back.min = form.depart.value; });
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  $("form-error").textContent = ""; $("submit").disabled = true; $("submit").textContent = "Recherche des prix…";
  try {
    const d = Object.fromEntries(new FormData(form));
    const t = await api("POST", "trips", { ...d, origin: form.origin.dataset.code, destination: form.destination.dataset.code, children: d.children || 0, stops: d.stops === "" ? null : Number(d.stops) });
    open.set(`${t.id}:chart`, true);
    $("dialog").close(); form.reset(); delete form.origin.dataset.code; delete form.destination.dataset.code;
    await load(); loadStatus().catch(() => {});
  } catch (err) { $("form-error").textContent = err.message; }
  $("submit").disabled = false; $("submit").textContent = "Suivre ce voyage";
});

const start = () => load().catch((e) => { $("notice").textContent = e.message; $("notice").hidden = false; });
start(); loadStatus().catch(() => {});
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("dialog").open) start(); });
