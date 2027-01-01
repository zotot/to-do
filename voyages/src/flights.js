// Source des prix : Google Flights, lu par SerpApi (https://serpapi.com/google-flights-api).

const isoDay = (seconds) => new Date(seconds * 1000).toISOString().slice(0, 10);

export function searchParams(trip) {
  return {
    engine: "google_flights", hl: "fr", gl: "fr", currency: "EUR",
    departure_id: trip.origin, arrival_id: trip.destination,
    outbound_date: trip.depart, type: trip.back ? 1 : 2, ...(trip.back && { return_date: trip.back }),
    adults: trip.adults, children: trip.children,
    stops: { 0: 1, 1: 2, 2: 3 }[trip.stops] ?? 0, // SerpApi : 1 = direct, 2 = une escale au plus, 3 = deux, 0 = toutes
    ...(trip.maxHours && { max_duration: trip.maxHours * 60 }),
    sort_by: 2, // par prix
  };
}

function offer(o) {
  const first = o.flights[0], last = o.flights.at(-1);
  return {
    price: o.price, duration: o.total_duration ?? null, stops: o.flights.length - 1,
    airlines: [...new Set(o.flights.map((f) => f.airline))].join(", "),
    from: first.departure_airport.id, to: last.arrival_airport.id,
    leave: first.departure_airport.time, arrive: last.arrival_airport.time,
  };
}

export function parseResult(json) {
  const offers = [...(json.best_flights ?? []), ...(json.other_flights ?? [])]
    .filter((o) => o.price > 0 && o.flights?.length)
    .map(offer).sort((a, b) => a.price - b.price);
  const info = json.price_insights ?? {};
  const [low, high] = info.typical_price_range ?? [];
  const url = json.search_metadata?.google_flights_url;
  return {
    price: offers[0]?.price ?? null,
    duration: offers[0]?.duration ?? null,
    offers: offers.slice(0, 5),
    low: low ?? null, high: high ?? null,
    level: ["low", "typical", "high"].includes(info.price_level) ? info.price_level : null,
    past: (info.price_history ?? []).filter((p) => p.length === 2 && p[1] > 0).map(([t, p]) => [isoDay(t), p]),
    url: /^https:\/\/www\.google\.[a-z.]+\//.test(url ?? "") ? url : null,
  };
}

export function createSource({ key, base = "https://serpapi.com" }) {
  // La clé voyage dans l'adresse : ne jamais recopier l'adresse dans une erreur ou un journal.
  async function get(path, params) {
    let res, json;
    try {
      res = await fetch(`${base}${path}?${new URLSearchParams({ ...params, api_key: key })}`, { signal: AbortSignal.timeout(90_000) });
      json = await res.json();
    } catch { throw new Error("SerpApi ne répond pas."); }
    if (res.status === 401) throw new Error("Clé SerpApi refusée.");
    if (res.status === 429) throw new Error("Quota de recherches SerpApi épuisé.");
    // Une recherche sans résultat est une réponse valable, pas une panne.
    if (json.error && !/hasn't returned any results/i.test(json.error)) throw new Error(`SerpApi : ${String(json.error).slice(0, 200)}`);
    if (!res.ok && !json.error) throw new Error(`SerpApi a répondu ${res.status}.`);
    return json;
  }
  return {
    search: async (trip) => parseResult(await get("/search.json", searchParams(trip))),
    async account() {
      const a = await get("/account.json", {});
      return { perMonth: a.searches_per_month ?? null, left: a.total_searches_left ?? null };
    },
  };
}
