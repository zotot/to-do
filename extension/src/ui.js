// Composants communs au panneau Amazon et au tableau de bord.
globalThis.PX = (() => {
  const DAY = 86_400_000;
  const euros = (n) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n);
  const money = (n, c) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: c }).format(n);
  const date = (t, o = { day: "numeric", month: "short", year: "numeric" }) => new Date(t).toLocaleDateString("fr-FR", o);
  const moment = (t) => new Date(t).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
  const STATUS = {
    unavailable: "Pas d'offre neuve", used: "Occasion seulement", missing: "Non vendu ici",
    variant: "Autre variante", captcha: "Vérification Amazon", error: "Lecture impossible", pending: "Pas encore relevé",
  };

  async function send(type, data = {}) {
    const res = await chrome.runtime.sendMessage({ type, ...data });
    if (!res || res.error) throw new Error(res?.error ?? "L'extension ne répond pas. Rechargez la page.");
    return res.data;
  }

  // Tout texte passe par des nœuds texte : les titres viennent de pages web.
  function h(tag, props = {}, ...children) {
    const svg = ["svg", "path", "line", "text", "circle", "g"].includes(tag);
    const el = svg ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "style") Object.assign(el.style, v);
      else if (k === "value") el.value = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
    return el;
  }

  function delta(c, withDiff = false) {
    if (!c) return h("span", { class: "muted" }, "–");
    if (Math.abs(c.diff) < 0.01) return h("span", { class: "muted" }, "= stable");
    const up = c.diff > 0;
    const pct = `${Math.abs(c.pct).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
    return h("span", { class: `delta ${up ? "up" : "down"}` },
      `${up ? "▲ +" : "▼ −"}${pct}${withDiff ? ` (${up ? "+" : "−"}${euros(Math.abs(c.diff))})` : ""}`);
  }

  const valueAt = (s, t) => { let v = null; for (const p of s) { if (p[0] > t) break; v = p[1]; } return v; };

  function clip(series, from, now) {
    const start = valueAt(series, from);
    const pts = series.filter((p) => p[0] > from && p[0] <= now);
    if (start !== null) pts.unshift([from, start]);
    return pts;
  }

  // Tracé en escalier : un prix reste le même jusqu'au relevé qui le voit changer.
  function stepPath(pts, x, y, now) {
    let d = "", open = false;
    pts.forEach(([t, p], i) => {
      if (p === null) { open = false; return; }
      d += `${open ? "V" : `M${x(t)},`}${y(p)}`;
      d += `H${x(pts[i + 1]?.[0] ?? now)}`;
      open = true;
    });
    return d;
  }

  function spark(series, now) {
    const first = series.find((p) => p[1] !== null);
    if (!first) return h("span");
    const from = Math.max(now - 90 * DAY, first[0]);
    const pts = clip(series, from, now);
    const vals = pts.map((p) => p[1]).filter((v) => v !== null);
    const [lo, hi] = [Math.min(...vals), Math.max(...vals)];
    const x = (t) => 2 + ((t - from) / Math.max(1, now - from)) * 116;
    const y = (p) => (hi === lo ? 16 : 28 - ((p - lo) / (hi - lo)) * 24);
    return h("svg", { viewBox: "0 0 120 32", width: 120, height: 32, "aria-hidden": "true" },
      h("path", { d: stepPath(pts, x, y, now), fill: "none", stroke: "var(--s1)", "stroke-width": 2 }));
  }

  function chart(lines, days, now, narrow) {
    const W = narrow ? 350 : 560, H = 210, L = 58, R = 10, T = 10, B = 24;
    const starts = lines.flatMap((l) => l.series.slice(0, 1).map((p) => p[0]));
    if (!starts.length) return h("p", { class: "muted" }, "Aucun prix relevé pour l'instant.");
    // Le tracé commence au premier relevé, même récent : sinon la courbe serait un point collé au bord droit.
    const from = Math.min(now - 60_000, Math.max(now - days * DAY, Math.min(...starts)));
    const data = lines.map((l) => {
      const pts = clip(l.series, from, now);
      if (pts.length && now - pts[0][0] < 60_000) pts[0] = [from, pts[0][1]];
      return { ...l, pts };
    });
    const vals = data.flatMap((l) => l.pts.map((p) => p[1])).filter((v) => v !== null);
    if (!vals.length) return h("p", { class: "muted" }, "Aucun prix sur cette période.");
    const pad = Math.max((Math.max(...vals) - Math.min(...vals)) * 0.12, Math.max(...vals) * 0.02);
    const lo = Math.max(0, Math.min(...vals) - pad), hi = Math.max(...vals) + pad;
    const x = (t) => L + ((t - from) / (now - from)) * (W - L - R);
    const y = (p) => T + (1 - (p - lo) / (hi - lo)) * (H - T - B);
    const short = now - from < 2 * DAY ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" };
    const label = (t) => (short.hour ? new Date(t).toLocaleTimeString("fr-FR", short) : date(t, short));

    const cross = h("line", { y1: T, y2: H - B, stroke: "var(--ink2)", visibility: "hidden" });
    const tip = h("div", { class: "tip", hidden: true });
    const svg = h("svg", {
      viewBox: `0 0 ${W} ${H}`, tabindex: 0, role: "img",
      "aria-label": `Évolution du prix : ${data.map((l) => l.name).join(", ")}. Le détail est dans le journal des changements.`,
    },
    [0, 0.5, 1].map((k) => {
      const v = lo + pad * 0.5 + (hi - lo - pad) * k;
      return h("g", {}, h("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: "var(--line)" }),
        h("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, euros(v)));
    }),
    [0, 0.5, 1].map((k) => h("text", { x: L + k * (W - L - R), y: H - 6, "text-anchor": ["start", "middle", "end"][k * 2] }, label(from + k * (now - from)))),
    [...data].reverse().map((l) => h("path", { d: stepPath(l.pts, x, y, now), fill: "none", stroke: l.color, "stroke-width": 2, "stroke-linejoin": "round" })),
    data.map((l) => { const p = l.pts.at(-1); return p && p[1] !== null && h("circle", { cx: W - R, cy: y(p[1]), r: 4, fill: l.color, stroke: "var(--surface)", "stroke-width": 2 }); }),
    cross);

    let at = now;
    const show = (t) => {
      at = Math.min(now, Math.max(from, t));
      const px = x(at);
      cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.setAttribute("visibility", "visible");
      tip.hidden = false;
      tip.replaceChildren(h("div", { class: "muted" }, short.hour ? `${date(at)}, ${label(at)}` : date(at)), ...data.map((l) => {
        const v = valueAt(l.pts, at);
        return h("div", {}, h("span", { class: "key", style: { background: l.color } }), h("b", {}, v === null ? "aucun prix" : euros(v)), ` ${l.name}`);
      }));
      const ratio = px / W;
      Object.assign(tip.style, ratio > 0.5 ? { right: `${(1 - ratio) * 100 + 2}%`, left: "auto" } : { left: `${ratio * 100 + 2}%`, right: "auto" });
    };
    const hide = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); };
    svg.addEventListener("pointermove", (e) => {
      const r = svg.getBoundingClientRect();
      show(from + ((((e.clientX - r.left) / r.width) * W - L) / (W - L - R)) * (now - from));
    });
    svg.addEventListener("pointerleave", hide);
    svg.addEventListener("focus", () => svg.matches(":focus-visible") && show(at));
    svg.addEventListener("blur", hide);
    svg.addEventListener("keydown", (e) => {
      const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (dir) { e.preventDefault(); show(at + (dir * (now - from)) / 40); }
    });
    return h("div", {},
      data.length > 1 && h("div", { class: "legend" }, data.map((l) => h("span", {}, h("span", { class: "key", style: { background: l.color } }), l.name))),
      h("div", { class: "chart" }, svg, tip));
  }

  function verdict(v) {
    const s = v.stats;
    if (!s || v.current === null) return "Aucune offre neuve trouvée pour le moment.";
    if (v.best.length === 1 && v.now - s.since < DAY) return "Premier relevé : l'évolution apparaîtra dès qu'un prix changera.";
    if (s.min.price === s.max.price) return `Prix inchangé depuis le premier relevé, le ${date(s.since)}.`;
    if (v.current <= s.min.price) return `C'est le prix le plus bas relevé depuis le ${date(s.since)}.`;
    return `${euros(v.current - s.min.price)} de plus que le plus bas relevé (${euros(s.min.price)}, le ${date(s.min.at)}).`;
  }

  function journal(v) {
    const rows = [];
    for (const o of v.offers) {
      let prev = null;
      for (const [t, p] of v.series[o.store]) {
        rows.push({ t, o, p, c: p !== null && prev !== null ? { diff: p - prev, pct: ((p - prev) / prev) * 100 } : null });
        if (p !== null) prev = p;
      }
    }
    return rows.sort((a, b) => b.t - a.t).slice(0, 100);
  }

  /** Graphique Keepa : l'évolution d'avant l'installation. ctx.keepa évite de le redemander à chaque rendu. */
  function keepaChart(v, ctx, narrow) {
    const o = v.offers.find((x) => x.store === ctx.store) ?? v.offers.find((x) => x.store === "fr") ?? v.offers.find((x) => x.keepa);
    if (!o) return null;
    const box = h("div", { class: "keepa" });
    const title = h("b", {}, `Avant le suivi : Amazon ${o.name}, d'après Keepa`);
    const note = (text) => box.replaceChildren(title, h("p", { class: "muted" }, text));
    if (!o.keepa) { note("Keepa ne couvre pas ce pays."); return box; }

    const key = `${o.store}:${ctx.days}`;
    if (ctx.keepa?.key !== key) ctx.keepa = { key, load: send("keepa", { asin: v.asin, store: o.store, days: ctx.days, narrow }) };
    const { load } = ctx.keepa;
    note("Chargement…");
    load.then((image) => {
      if (!image) return note("Keepa n'a pas d'historique pour ce produit dans ce pays.");
      box.replaceChildren(title, h("img", { src: image, alt: `Graphique Keepa des prix sur Amazon ${o.name}` }),
        h("p", { class: "muted" }, "Orange : vendu par Amazon. Violet : neuf, tous vendeurs."));
    }, () => {
      if (ctx.keepa?.load === load) ctx.keepa = null; // nouvel essai au prochain affichage
      note("Keepa ne répond pas. Réessayez plus tard.");
    });
    return box;
  }

  /** Vue complète d'un produit. ctx garde les choix d'affichage entre deux rendus. */
  function productView(v, ctx, onChange) {
    const redraw = () => root.replaceWith(root = build());
    const act = async (e, type, data) => {
      e.target.disabled = true;
      try { onChange(await send(type, { asin: v.asin, ...data })); } catch (err) { ctx.message = err.message; redraw(); }
    };
    let root = build();
    return root;

    function build() {
      const priced = v.offers.filter((o) => o.eur !== null);
      const cheapest = v.current !== null && priced.find((o) => o.eur === v.current);
      const picked = v.offers.find((o) => o.store === ctx.store);
      const lines = [{ name: "Meilleur prix Europe", color: "var(--s1)", series: v.best }];
      if (picked) lines.push({ name: `Amazon ${picked.name}`, color: "var(--s2)", series: v.series[picked.store] });
      ctx.days ??= 90;
      const narrow = Boolean(ctx.narrow || innerWidth < 600);

      const own = h("div", { class: "own" }, h("b", {}, "Depuis le suivi"), chart(lines, ctx.days, v.now, narrow),
        h("p", { class: "muted" }, "Courbe et alertes : prix du produit, hors livraison."));
      const keepa = v.keepa ? keepaChart(v, ctx, narrow) : null;
      // Un seul graphique au-dessus des pays : Keepa tant que notre courbe n'a encore rien à montrer.
      const flat = keepa && (!v.stats || v.stats.min.price === v.stats.max.price);

      const target = h("input", { type: "number", min: 0, step: "0.01", placeholder: "Prix cible", "aria-label": "Prix cible en euros", value: v.target ?? "" });
      return h("div", {},
        h("div", { class: "headline" },
          h("b", { class: "num" }, v.current === null ? "–" : euros(v.current)),
          delta(v.changes.d30, true),
          v.changes.d30 && h("span", { class: "muted" }, v.now - v.changes.d30.since < 29 * DAY ? `depuis le ${date(v.changes.d30.since)}` : "sur 30 jours")),
        h("p", { class: "verdict muted" }, cheapest && `Meilleur prix hors livraison, chez Amazon ${cheapest.name}. `, verdict(v)),

        h("div", { class: "bar" },
          h("div", { class: "ranges", role: "group", "aria-label": "Période" }, [[30, "30 j"], [90, "90 j"], [365, "1 an"], [36500, "Tout"]].map(([d, l]) =>
            h("button", { type: "button", "aria-pressed": String(ctx.days === d), onclick: () => { ctx.days = d; redraw(); } }, l))),
          h("select", { "aria-label": "Comparer avec un pays", onchange: (e) => { ctx.store = e.target.value; redraw(); } },
            h("option", { value: "" }, "Comparer à…"),
            v.offers.filter((o) => v.series[o.store].length).map((o) => h("option", { value: o.store, selected: o.store === ctx.store }, `${o.flag} ${o.name}`)))),
        flat ? keepa : own,

        h("table", { class: "offers", "aria-label": "Prix par pays" }, h("tbody", {}, v.offers.map((o) => {
          const best = priced.length > 1 && o === priced[0];
          return h("tr", { class: best ? "best" : "" },
            h("td", {}, h("a", { href: o.url, target: "_blank", rel: "noreferrer" }, `${o.flag} ${o.name}`),
              best && h("span", { class: "sub down" }, o.ship === null ? "Le moins cher, livraison à vérifier" : "Le moins cher, livraison comprise"),
              o.eur !== null && o.status !== "ok" && h("span", { class: "sub muted" }, `Relevé du ${date(o.okAt)}`)),
            h("td", {}, o.eur !== null && delta(o.change)),
            h("td", { class: "r" }, o.price && o.eur === null
              ? [money(o.price, o.currency), h("span", { class: "sub muted" }, "taux de change absent")]
              : o.eur === null ? h("span", { class: "muted" }, STATUS[o.status])
                : [h("span", { class: "num" }, euros(o.total)),
                  h("span", { class: "sub muted num" }, o.ship === null ? "hors livraison" : o.ship === 0 ? "livraison gratuite" : `dont ${euros(o.ship)} livraison`),
                  o.currency !== "EUR" && h("span", { class: "sub muted num" }, money(o.price, o.currency))]));
        }))),
        v.offers.some((o) => o.status === "captcha") && h("p", { class: "muted" }, "« Vérification Amazon » : ouvrez ce pays, validez la vérification, puis actualisez."),
        v.offers.some((o) => o.store === "uk" && o.eur !== null) && h("p", { class: "muted" }, "Royaume-Uni : TVA et droits d'importation possibles en plus."),

        flat ? own : keepa,
        v.stats && h("div", { class: "stats" },
          h("div", {}, h("span", { class: "muted" }, "Plus bas"), h("b", { class: "num" }, euros(v.stats.min.price))),
          h("div", {}, h("span", { class: "muted" }, "Moyenne"), h("b", { class: "num" }, euros(v.stats.avg))),
          h("div", {}, h("span", { class: "muted" }, "Plus haut"), h("b", { class: "num" }, euros(v.stats.max.price)))),

        h("details", { open: ctx.log, ontoggle: (e) => { ctx.log = e.target.open; } }, h("summary", {}, "Journal des changements"),
          h("table", { class: "log" }, h("tbody", {}, journal(v).map((r) => h("tr", {},
            h("td", {}, date(r.t)), h("td", {}, `${r.o.flag} ${r.o.name}`),
            h("td", { class: "r num" }, r.p === null ? "plus d'offre" : euros(r.p)),
            h("td", { class: "r" }, r.p === null ? "" : r.c ? delta(r.c) : h("span", { class: "muted" }, "1er relevé"))))))),

        h("div", { class: "actions" },
          h("button", { type: "button", class: v.tracked ? "" : "main", onclick: (e) => act(e, "track", { tracked: !v.tracked }) }, v.tracked ? "Ne plus suivre" : "Suivre ce prix"),
          h("button", { type: "button", onclick: (e) => { e.target.textContent = "Relevé en cours…"; act(e, "refresh", { force: true }); } }, "Actualiser"),
          h("a", { class: "muted", href: `https://keepa.com/#!product/4-${v.asin}`, target: "_blank", rel: "noreferrer" }, "Ouvrir sur Keepa")),
        v.tracked && h("form", { class: "actions", onsubmit: (e) => { e.preventDefault(); act({ target: e.submitter ?? {} }, "target", { target: target.value }); } },
          h("label", { class: "muted" }, "M'alerter sous "), target, h("button", {}, "Enregistrer")),
        ctx.message && h("p", { class: "up", role: "alert" }, ctx.message),
        v.checkedAt > 0 && h("p", { class: "muted" }, `Dernier relevé : ${moment(v.checkedAt)}. `, v.tracked
          ? `Prochain relevé automatique : ${v.nextAt > v.now ? moment(v.nextAt) : "dans quelques minutes"}, navigateur ouvert.`
          : "Produit non suivi : les prix ne sont relevés que quand vous ouvrez sa page."));
    }
  }

  /** Prévient quand des produits changent en arrière-plan (relevé automatique, autre onglet). */
  function onProductChange(fn) {
    let timer;
    const asins = new Set();
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      for (const k of Object.keys(changes)) if (k.startsWith("p:")) asins.add(k.slice(2));
      if (!asins.size) return;
      clearTimeout(timer);
      timer = setTimeout(() => { const list = [...asins]; asins.clear(); fn(list); }, 300);
    });
  }

  return { onProductChange, h, send, euros, delta, spark, productView };
})();
