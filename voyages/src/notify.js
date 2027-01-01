// Notification sur le téléphone par l'application Home Assistant.
export function createNotifier({ url, token, service }) {
  const name = service.replace(/^notify\./, "");
  return async ({ title, message, url: link, tag }) => {
    let res;
    try {
      res = await fetch(`${url.replace(/\/+$/, "")}/api/services/notify/${encodeURIComponent(name)}`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        // url : iPhone ; clickAction : Android
        body: JSON.stringify({ title, message, data: { tag, ...(link && { url: link, clickAction: link }) } }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch { throw new Error("Home Assistant ne répond pas."); }
    if (!res.ok) throw new Error(`Home Assistant a répondu ${res.status}.`);
  };
}
