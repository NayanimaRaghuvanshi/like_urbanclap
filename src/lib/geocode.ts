/**
 * Address search shared by browser and server.
 * The browser calls our own /api/geocode, which asks Photon (fast, search-as-you-type) and falls back to
 * Nominatim (better with full addresses) — both use OpenStreetMap data, free, no key.
 */

export interface Place {
  label: string; // main line, e.g. "Prestige Lakeside Habitat"
  detail: string; // second line, e.g. "Varthur, Bengaluru 560087"
  lat: number;
  lng: number;
  locality?: string;
  pin?: string;
  building?: string;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | undefined>;
}

const validPin = (p?: string) => (p && /^\d{6}$/.test(p.replace(/\s/g, "")) ? p.replace(/\s/g, "") : undefined);

/** Photon GeoJSON feature → Place */
export function toPlace(f: PhotonFeature): Place {
  const p = f.properties;
  const [lng, lat] = f.geometry.coordinates;
  const street = [p.housenumber, p.street].filter(Boolean).join(" ");
  const name = p.name || street || p.locality || p.district || p.city || "Selected place";
  const locality = p.locality || p.district || p.suburb || (p.name && p.type !== "house" && p.osm_key === "place" ? p.name : undefined) || p.city;
  const detail = [name !== street ? street : "", p.locality || p.district, p.city, p.postcode].filter((x) => x && x !== name).join(", ");
  const isBuilding = !!p.name && p.osm_key !== "place" && p.osm_key !== "highway" && p.osm_key !== "boundary";
  return { label: name, detail, lat, lng, locality, pin: validPin(p.postcode), building: isBuilding ? p.name : undefined };
}

export interface NominatimResult {
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  category?: string;
  type?: string;
  address?: Record<string, string | undefined>;
}

/** Nominatim result (format=jsonv2, addressdetails=1) → Place */
export function fromNominatim(r: NominatimResult): Place {
  const a = r.address ?? {};
  const street = [a.house_number, a.road].filter(Boolean).join(" ");
  const locality = a.suburb || a.neighbourhood || a.quarter || a.city_district || a.village || a.town || a.city;
  const name = r.name || a.building || a.amenity || a.residential || street || locality || r.display_name.split(",")[0];
  const city = a.city || a.town || a.county;
  const detail = [name !== street ? street : "", locality !== name ? locality : "", city, a.postcode].filter(Boolean).join(", ");
  const isBuilding = !!r.name && !["highway", "boundary", "place"].includes(r.category ?? "");
  return { label: name, detail, lat: Number(r.lat), lng: Number(r.lon), locality, pin: validPin(a.postcode), building: isBuilding ? r.name : undefined };
}

/**
 * Typed addresses often include flat numbers and PIN codes that confuse map search
 * ("Flat 302, Sunshine Apartments, 5th Cross, HSR Layout 560102"). Produce simpler variants to try in order.
 */
export function queryVariants(raw: string): string[] {
  const q = raw.replace(/\s+/g, " ").trim();
  const pin = q.match(/\b\d{6}\b/)?.[0];
  const parts = q
    .replace(/\b\d{6}\b/g, "")
    .split(/[,\n]/)
    .map((s) => s.replace(/\b(flat|house|h\.?\s?no|door|plot|apt|apartment no|no|#)\.?\s*[:\-]?\s*[\w/-]*\d[\w/-]*/gi, "").replace(/^\s*[\w/-]*\d[\w/-]*\s*$/, "").trim())
    .filter((s) => s.length > 1);
  const out = [q];
  const cleaned = parts.join(", ");
  if (cleaned && cleaned !== q) out.push(cleaned);
  if (parts.length >= 2) {
    out.push(parts[0]); // society / building name alone — usually the most distinctive part
    if (parts.length > 2) {
      out.push(`${parts[0]}, ${parts[parts.length - 1]}`); // building + city
      out.push(parts.slice(-2).join(", ")); // area + city
    }
  }
  if (pin) out.push(pin);
  return Array.from(new Set(out.filter((x) => x.length >= 3))).slice(0, 6);
}

/* ---------------- Browser helpers (call our own API) ---------------- */

/** As-you-type suggestions (fast). Set `full` when the customer presses Search/Enter for a thorough lookup. */
export async function searchPlaces(q: string, signal?: AbortSignal, full = false): Promise<Place[]> {
  const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}${full ? "&full=1" : ""}`, { signal });
  if (!res.ok) throw new Error("Search is unavailable right now");
  return ((await res.json()) as { places: Place[] }).places;
}

export async function reversePlace(lat: number, lng: number, signal?: AbortSignal): Promise<Place | null> {
  const res = await fetch(`/api/geocode?lat=${lat}&lng=${lng}`, { signal });
  if (!res.ok) return null;
  return ((await res.json()) as { place: Place | null }).place;
}
