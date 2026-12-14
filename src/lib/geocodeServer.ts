import "server-only";
import { BASE, SITE_URL, SUPPORT_EMAIL } from "./config";
import { fromNominatim, queryVariants, toPlace, type NominatimResult, type Place } from "./geocode";

const PHOTON = process.env.PHOTON_URL || "https://photon.komoot.io";
const NOMINATIM = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org";
const INDIA_BBOX = "68.1,6.5,97.4,35.7";
// Nominatim's usage policy asks for an identifying User-Agent and at most 1 request per second.
const UA = `HomeServ/1.0 (+${SITE_URL}; ${SUPPORT_EMAIL})`;

/* Small in-memory cache: the same searches repeat a lot, and it keeps us polite to the free services. */
const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, fn: () => Promise<T>, ttlMs = 6 * 60 * 60 * 1000): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await fn();
  // Don't remember empty answers — they're often a temporary outage of the free service.
  const empty = value == null || (Array.isArray(value) && value.length === 0);
  if (!empty) {
    if (cache.size > 500) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: Date.now(), value });
  }
  return value;
}

async function getJson<T>(url: URL, timeoutMs: number): Promise<T> {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", "Accept-Language": "en" }, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  if (!res.ok) throw new Error(`${url.host} ${res.status}`);
  return (await res.json()) as T;
}

async function photon(q: string): Promise<Place[]> {
  const u = new URL(PHOTON + "/api/");
  u.searchParams.set("q", q);
  u.searchParams.set("limit", "6");
  u.searchParams.set("lang", "en");
  u.searchParams.set("lat", String(BASE.lat));
  u.searchParams.set("lon", String(BASE.lng));
  u.searchParams.set("bbox", INDIA_BBOX);
  const json = await getJson<{ features?: Parameters<typeof toPlace>[0][] }>(u, 4000);
  return (json.features ?? []).map(toPlace);
}

let nominatimNext = 0;
async function nominatimSlot() {
  const wait = nominatimNext - Date.now();
  nominatimNext = Math.max(Date.now(), nominatimNext) + 1100;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

async function nominatim(q: string): Promise<Place[]> {
  await nominatimSlot();
  const u = new URL(NOMINATIM + "/search");
  u.searchParams.set("q", q);
  u.searchParams.set("format", "jsonv2");
  u.searchParams.set("addressdetails", "1");
  u.searchParams.set("limit", "6");
  u.searchParams.set("countrycodes", "in");
  // Prefer results around the business without excluding the rest of India.
  u.searchParams.set("viewbox", `${BASE.lng - 0.3},${BASE.lat + 0.3},${BASE.lng + 0.3},${BASE.lat - 0.3}`);
  const json = await getJson<NominatimResult[]>(u, 6000);
  return json.map(fromNominatim);
}

const dedupe = (list: Place[]) => {
  const seen = new Set<string>();
  return list.filter((p) => {
    const k = `${p.label.toLowerCase()}|${p.lat.toFixed(3)}|${p.lng.toFixed(3)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/**
 * Suggestions while typing use Photon only (Nominatim doesn't allow search-as-you-type).
 * When the customer presses Search (`full`), we also ask Nominatim, and try simplified versions of a long address.
 */
export async function geocode(q: string, full: boolean): Promise<Place[]> {
  return cached(`${full ? "F" : "S"}:${q.toLowerCase()}`, async () => {
    const variants = queryVariants(q);
    let results: Place[] = [];
    for (const v of variants.slice(0, full ? 4 : 2)) {
      try {
        results = await photon(v);
      } catch (e) {
        console.warn("[geocode] photon", (e as Error).message);
      }
      if (results.length) break;
    }
    if (full || !results.length) {
      // Nominatim only for an explicit search, or once as a fallback when Photon found nothing/was down.
      for (const v of full ? variants.slice(0, 5) : variants.slice(0, 1)) {
        try {
          const n = await nominatim(v);
          if (n.length) {
            results = full ? [...n, ...results] : n;
            break;
          }
        } catch (e) {
          console.warn("[geocode] nominatim", (e as Error).message);
        }
      }
    }
    return dedupe(results).slice(0, 7);
  });
}

export async function reverseGeocode(lat: number, lng: number): Promise<Place | null> {
  const key = `R:${lat.toFixed(5)},${lng.toFixed(5)}`;
  return cached(key, async () => {
    try {
      const u = new URL(PHOTON + "/reverse");
      u.searchParams.set("lat", String(lat));
      u.searchParams.set("lon", String(lng));
      u.searchParams.set("lang", "en");
      const json = await getJson<{ features?: Parameters<typeof toPlace>[0][] }>(u, 4000);
      if (json.features?.[0]) return toPlace(json.features[0]);
    } catch (e) {
      console.warn("[geocode] photon reverse", (e as Error).message);
    }
    try {
      await nominatimSlot();
      const u = new URL(NOMINATIM + "/reverse");
      u.searchParams.set("lat", String(lat));
      u.searchParams.set("lon", String(lng));
      u.searchParams.set("format", "jsonv2");
      u.searchParams.set("addressdetails", "1");
      const r = await getJson<NominatimResult & { error?: string }>(u, 6000);
      return r.error ? null : fromNominatim(r);
    } catch (e) {
      console.warn("[geocode] nominatim reverse", (e as Error).message);
      return null;
    }
  });
}
