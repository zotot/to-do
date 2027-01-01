import { mkdirSync } from "node:fs";
import { createApp } from "./app.js";
import { createNotifier } from "./notify.js";
import { createSource } from "./flights.js";
import { openStore } from "./store.js";

const env = process.env;
const data = env.DATA_DIR || "./var";
mkdirSync(data, { recursive: true });
const store = openStore(`${data}/voyages.db`);
const source = env.SERPAPI_KEY ? createSource({ key: env.SERPAPI_KEY, base: env.SERPAPI_URL || undefined }) : null;
const notify = env.HA_URL && env.HA_TOKEN && env.HA_SERVICE
  ? createNotifier({ url: env.HA_URL, token: env.HA_TOKEN, service: env.HA_SERVICE }) : null;
const app = createApp({ store, source, notify, threshold: Number(env.ALERT_PERCENT) || 5, timeZone: env.TZ || "Europe/Paris" });

const port = Number(env.PORT) || 8095;
app.server.listen(port, () => console.log(`Voyages : port ${port}. Source ${source ? "configurée" : "absente"}, notifications ${notify ? "configurées" : "absentes"}.`));
const run = () => app.tick().catch((e) => console.error(e));
setTimeout(run, 5_000);
setInterval(run, 10 * 60_000);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => { app.server.close(); app.server.closeAllConnections(); store.close(); process.exit(0); });
}
