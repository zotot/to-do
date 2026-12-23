const { h, send, euros, delta, spark, productView, onProductChange } = PX;
const $ = (id) => document.getElementById(id);
const FILTERS = {
  tracked: ["Suivis", (v) => v.tracked],
  down: ["En baisse", (v) => v.tracked && v.changes.d30?.diff < 0],
  up: ["En hausse", (v) => v.tracked && v.changes.d30?.diff > 0],
  seen: ["Consultés", (v) => !v.tracked],
};
let products = [], filter = "tracked", opened = null;
const contexts = {};
const status = (text) => { $("status").textContent = text; };

function render() {
  $("filters").replaceChildren(...Object.entries(FILTERS).map(([k, [label, test]]) =>
    h("button", { "aria-pressed": String(k === filter), onclick: () => { filter = k; render(); } }, `${label} (${products.filter(test).length})`)));
  const shown = products.filter(FILTERS[filter][1]).sort((a, b) => b.seenAt - a.seenAt);
  if (!shown.length) {
    $("list").replaceChildren(h("p", { class: "muted" }, filter === "tracked"
      ? "Aucun produit suivi. Collez un lien ci-dessus, ou cliquez sur « Suivre ce prix » depuis une page Amazon."
      : "Aucun produit ici pour l'instant. Les évolutions portent sur les 30 derniers jours."));
    return;
  }
  $("list").replaceChildren(...shown.map((v) => {
    const isOpen = opened === v.asin;
    const best = v.offers.find((o) => o.eur === v.current);
    return h("article", { class: "item" },
      h("button", { class: "row", "aria-expanded": String(isOpen), onclick: () => { opened = isOpen ? null : v.asin; render(); } },
        v.image ? h("img", { src: v.image, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : h("span"),
        h("span", {}, h("span", { class: "name" }, v.title || v.asin), h("span", { class: "muted" }, best && v.current !== null ? `${best.flag} ${best.name}` : "Aucune offre neuve")),
        spark(v.best, v.now),
        h("span", { class: "price" }, h("b", { class: "num" }, v.current === null ? "–" : euros(v.current)), delta(v.changes.d30))),
      isOpen && h("div", { class: "detail" },
        productView(v, contexts[v.asin] ??= {}, (next) => { products = products.map((p) => (p.asin === next.asin ? next : p)); render(); }),
        h("button", {
          onclick: async () => {
            if (!confirm("Supprimer ce produit et tout son historique ?")) return;
            await send("remove", { asin: v.asin });
            await load();
          },
        }, "Supprimer l'historique")));
  }));
}

async function load() {
  products = await send("list");
  render();
}

$("add").addEventListener("submit", async (e) => {
  e.preventDefault();
  const button = e.submitter;
  button.disabled = true;
  status("Comparaison des prix en cours…");
  try {
    const asin = $("url").value;
    await send("refresh", { asin });
    const v = await send("track", { asin, tracked: true });
    $("url").value = "";
    filter = "tracked"; opened = v.asin;
    await load();
    status(v.current === null ? "Produit ajouté, mais aucun prix n'a pu être relevé." : "Produit ajouté au suivi.");
  } catch (err) { status(err.message); }
  button.disabled = false;
});

async function renderSettings() {
  const { settings: s, stores } = await send("settings");
  const box = (name, value, label, checked) => h("label", {}, h("input", { type: "checkbox", name, value, checked }), label);
  const file = h("input", {
    type: "file", accept: ".json", hidden: true,
    onchange: async (e) => {
      try {
        const n = await send("import", { data: JSON.parse(await e.target.files[0].text()) });
        await load(); await renderSettings();
        status(`${n} produit(s) restauré(s).`);
      } catch (err) { status(err instanceof SyntaxError ? "Ce fichier est illisible." : err.message); }
    },
  });
  const form = h("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      const d = new FormData(form);
      await send("settings", { value: { stores: d.getAll("stores"), interval: d.get("interval"), threshold: d.get("threshold"), notifyDrop: d.has("drop"), notifyRise: d.has("rise"), keepa: d.has("keepa") } });
      await load(); await renderSettings();
      status("Réglages enregistrés.");
    },
  },
  h("fieldset", {}, h("legend", {}, "Pays comparés"), Object.entries(stores).map(([k, o]) => box("stores", k, `${o.flag} ${o.name}`, s.stores.includes(k)))),
  h("fieldset", {}, h("legend", {}, "Relevé automatique"), h("label", {}, "Toutes les ",
    h("select", { name: "interval" }, [6, 12, 24, 48].map((n) => h("option", { value: n, selected: n === s.interval }, `${n} heures`))))),
  h("fieldset", {}, h("legend", {}, "Alertes"), box("drop", 1, "Baisse", s.notifyDrop), box("rise", 1, "Hausse", s.notifyRise),
    h("label", {}, "à partir de ", h("input", { type: "number", name: "threshold", min: 1, max: 90, value: s.threshold }), "%")),
  h("fieldset", {}, h("legend", {}, "Historique Keepa"), box("keepa", 1, "Afficher le graphique (la référence du produit consulté est envoyée à Keepa)", s.keepa)),
  h("div", { class: "actions" }, h("button", { class: "main" }, "Enregistrer les réglages"),
    h("button", {
      type: "button",
      onclick: async () => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(await send("export"))], { type: "application/json" }));
        h("a", { href: url, download: `prixeurope-${new Date().toISOString().slice(0, 10)}.json` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      },
    }, "Exporter une sauvegarde"),
    h("button", { type: "button", onclick: () => file.click() }, "Restaurer"), file));
  $("form").replaceChildren(form);
}

$("refresh").addEventListener("click", async (e) => {
  const button = e.currentTarget;
  const list = products.filter((v) => v.tracked);
  button.disabled = true;
  let n = 0;
  try {
    for (const v of list) {
      status(`Relevé ${++n} sur ${list.length}…`);
      await send("refresh", { asin: v.asin, force: true });
    }
    status(list.length ? "Tous les prix suivis sont à jour." : "Aucun produit suivi à actualiser.");
  } catch (err) { status(err.message); }
  button.disabled = false;
});

onProductChange(() => {
  if (!$("list").contains(document.activeElement) || !document.activeElement.matches("input, select")) load().catch((e) => status(e.message));
});

load().catch((e) => status(e.message));
renderSettings();
