(() => {
  const { h, send, euros, productView, onProductChange } = PX;
  const RE = /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?=[/?#]|$)/i;
  let asin = null, host = null, open = true, ctx = { narrow: true }, view = null, message = "";

  const app = h("div", { class: "px float" });

  function mount() {
    host = h("div");
    const shadow = host.attachShadow({ mode: "closed" }); // isole nos styles de ceux d'Amazon
    const css = h("link", { rel: "stylesheet", href: chrome.runtime.getURL("src/ui.css") });
    app.style.visibility = "hidden";
    css.onload = () => { app.style.visibility = ""; };
    shadow.append(css, app);
    document.body.append(host);
  }

  function setOpen(value) {
    open = value;
    chrome.storage.local.set({ panelOpen: open });
    render();
  }

  function render() {
    if (!open) {
      const label = view?.current ? `Dès ${euros(view.current)} en Europe` : "Comparer les prix";
      app.replaceChildren(h("button", { class: "pill", onclick: () => setOpen(true) }, label));
      return;
    }
    const scroll = app.querySelector(".panel")?.scrollTop ?? 0;
    const panel = h("section", { class: "panel", "aria-label": "PrixEurope" },
      h("header", {}, h("strong", {}, "PrixEurope"), h("button", { onclick: () => setOpen(false) }, "Réduire")),
      message && h("p", { class: "muted", role: "status" }, message),
      view?.checkedAt ? productView(view, ctx, (v) => { if (v.asin === asin) { view = v; render(); } }) : null);
    app.replaceChildren(panel);
    panel.scrollTop = scroll;
  }

  async function load(id) {
    const still = () => asin === id; // l'utilisateur a pu changer de variante entre-temps
    view = null; ctx = { narrow: true }; message = "Comparaison des prix en cours…";
    render();
    try {
      const cached = await send("view", { asin: id, visit: true });
      if (!still()) return;
      view = cached; render();
      const fresh = await send("refresh", { asin: id });
      if (!still()) return;
      view = fresh; message = "";
    } catch (e) {
      if (!still()) return;
      message = e.message;
    }
    render();
  }

  function check() {
    const id = location.pathname.match(RE)?.[1].toUpperCase() ?? null;
    if (id === asin) return;
    asin = id;
    if (!id) { host?.remove(); host = null; return; }
    if (!host) mount();
    load(id);
  }

  onProductChange(async (asins) => {
    const id = asin;
    if (!id || !asins.includes(id)) return;
    const next = await send("view", { asin: id }).catch(() => null);
    // Ne pas redessiner sous les doigts de quelqu'un qui saisit un prix cible.
    if (!next || asin !== id || app.getRootNode().activeElement?.matches("input, select")) return;
    view = next; render();
  });

  chrome.storage.local.get("panelOpen").then((s) => {
    open = s.panelOpen ?? true;
    check();
    setInterval(check, 1000); // Amazon change de variante sans recharger la page
  });
})();
