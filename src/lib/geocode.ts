import { BASE } from "./config.ts";

/**
 * Place search & reverse lookup using Photon (OpenStreetMap data, https://photon.komoot.io) — free, no key,
 * designed for search-as-you-type. Results are biased towards the business base and limited to India.
 */
const PHOTON = "https://photon.komoot.io";
const INDIA_BBOX = "68.1,6.5,97.4,35.7";

export interface Place {
  label: string; // main line, e.g. "Prestige Lakeside Habitat"
  detail: string; // second line, e.g. "Varthur, Bengaluru 560087"
  lat: number;
  lng: number;
  locality?: string;
  pin?: string;
  building?: string;
}

interface Feature {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | undefined>;
}

export function toPlace(f: Feature): Place {
  const p = f.properties;
  const [lng, lat] = f.geometry.coordinates;
  const street = [p.housenumber, p.street].filter(Boolean).join(" ");
  const name = p.name || street || p.locality || p.district || p.city || "Selected place";
  const locality = p.locality || p.district || p.suburb || (p.name && p.type !== "house" && p.osm_key === "place" ? p.name : undefined) || p.city;
  const detail = [name !== street ? street : "", p.locality || p.district, p.city, p.postcode].filter((x) => x && x !== name).join(", ");
  const isBuilding = !!p.name && p.osm_key !== "place" && p.osm_key !== "highway" && p.osm_key !== "boundary";
  return { label: name, detail, lat, lng, locality, pin: p.postcode && /^\d{6}$/.test(p.postcode) ? p.postcode : undefined, building: isBuilding ? p.name : undefined };
}

export async function searchPlaces(q: string, signal?: AbortSignal): Promise<Place[]> {
  const u = new URL(PHOTON + "/api/");
  u.searchParams.set("q", q);
  u.searchParams.set("limit", "6");
  u.searchParams.set("lang", "en");
  u.searchParams.set("lat", String(BASE.lat));
  u.searchParams.set("lon", String(BASE.lng));
  u.searchParams.set("bbox", INDIA_BBOX);
  const res = await fetch(u, { signal });
  if (!res.ok) throw new Error("Search is unavailable right now");
  const json = (await res.json()) as { features?: Feature[] };
  return (json.features ?? []).map(toPlace);
}

export async function reversePlace(lat: number, lng: number, signal?: AbortSignal): Promise<Place | null> {
  const u = new URL(PHOTON + "/reverse");
  u.searchParams.set("lat", String(lat));
  u.searchParams.set("lon", String(lng));
  u.searchParams.set("lang", "en");
  const res = await fetch(u, { signal });
  if (!res.ok) return null;
  const json = (await res.json()) as { features?: Feature[] };
  return json.features?.[0] ? toPlace(json.features[0]) : null;
}
