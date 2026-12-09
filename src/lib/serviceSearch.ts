import { CATEGORIES } from "./catalog.ts";
import type { CategorySlug, Service } from "./types.ts";

/** Everyday words people type, mapped to categories (English + common Hinglish). */
const SYNONYMS: Record<CategorySlug, string[]> = {
  plumber: ["plumber", "plumbing", "tap", "leak", "leaking", "pipe", "toilet", "flush", "commode", "drain", "blockage", "block", "tank", "basin", "sink", "water", "shower", "nal", "nali", "geyser"],
  electrician: ["electrician", "electric", "electrical", "fan", "switch", "socket", "light", "bulb", "tubelight", "wiring", "wire", "mcb", "fuse", "inverter", "bijli", "geyser", "tv", "doorbell", "chandelier", "short circuit"],
  "wall-designer": ["wall", "design", "texture", "stencil", "wallpaper", "accent", "mural", "kids room", "pooja", "mandir"],
  "pvc-panels": ["pvc", "wpc", "panel", "panels", "fluted", "charcoal", "louver", "false ceiling", "ceiling", "tv backdrop", "cladding"],
  carpenter: ["carpenter", "carpentry", "lock", "door", "hinge", "drawer", "channel", "assembly", "assemble", "curtain", "blinds", "shelf", "bed repair", "sofa", "furniture repair", "mistri"],
  furniture: ["furniture", "wardrobe", "almirah", "kitchen", "modular", "tv unit", "bed", "study table", "shoe rack", "crockery"],
  painting: ["paint", "painting", "painter", "waterproof", "waterproofing", "polish", "seepage", "damp", "colour", "color"],
};

export interface ServiceHit {
  service: Service;
  score: number;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** Rank active services for a free-text query like "kitchen tap leaking" or "fan install". */
export function searchServices(query: string, services: Service[], limit = 8): ServiceHit[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const words = q.split(" ").filter((w) => w.length > 1);
  const catBoost = new Map<CategorySlug, number>();
  for (const [cat, syns] of Object.entries(SYNONYMS) as [CategorySlug, string[]][]) {
    let b = 0;
    for (const s of syns) if ((s.includes(" ") ? q.includes(s) : words.some((w) => w === s || (w.length >= 4 && s.startsWith(w))))) b += s.includes(" ") ? 3 : 2;
    if (b) catBoost.set(cat, b);
  }
  const hits: (ServiceHit & { direct: number })[] = [];
  for (const s of services) {
    if (!s.isActive) continue;
    const name = norm(s.name), sub = norm(s.sub), rest = norm([s.description, ...s.inclusions].join(" "));
    const cat = CATEGORIES.find((c) => c.slug === s.category);
    let score = 0;
    let direct = 0;
    if (name.includes(q)) score += 10;
    for (const w of words) {
      // "leak" matches "leaking", and "leaking" matches "leak" (simple stemming for words of 4+ letters)
      const prefix = (t: string) => t.split(" ").some((x) => x.startsWith(w) || (x.length >= 4 && w.startsWith(x)));
      if (prefix(name)) (score += 4), direct++;
      else if (prefix(sub)) (score += 3), direct++;
      else if (prefix(rest)) (score += 1), direct++;
      if (cat && prefix(norm(cat.shortName))) score += 2;
    }
    score += catBoost.get(s.category) ?? 0;
    if (name.includes(q)) direct++;
    if (score > 0) hits.push({ service: s, score: score + (s.isPackage ? -0.5 : 0), direct });
  }
  // If some services match the words themselves, don't pad results with same-category services.
  const anyDirect = hits.some((h) => h.direct > 0);
  return hits
    .filter((h) => !anyDirect || h.direct > 0)
    .map(({ service, score }) => ({ service, score }))
    .sort((a, b) => b.score - a.score || a.service.price - b.service.price).slice(0, limit);
}

export const POPULAR_SEARCHES = ["Tap leaking", "Fan installation", "PVC panels", "Switchboard repair", "Door lock", "Wall texture", "TV unit", "Painting"];
