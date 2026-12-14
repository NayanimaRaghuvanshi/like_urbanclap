const env = (k: string, d: string) => (typeof process !== "undefined" && process.env[k]) || d;

export const BASE = {
  lat: Number(env("NEXT_PUBLIC_BASE_LAT", "12.9116")),
  lng: Number(env("NEXT_PUBLIC_BASE_LNG", "77.6389")),
  name: env("NEXT_PUBLIC_BASE_NAME", "HSR Layout, Bengaluru"),
  city: "bangalore",
  cityName: "Bengaluru",
};

/** Service radius in metres. 0 = no restriction (serve every address). */
export const SERVICE_RADIUS_M = Number(env("NEXT_PUBLIC_SERVICE_RADIUS_M", "0"));
export const AREA_LIMITED = SERVICE_RADIUS_M > 0;
export const SUPPORT_PHONE = env("NEXT_PUBLIC_SUPPORT_PHONE", "+916394014604");
export const WHATSAPP_NUMBER = env("NEXT_PUBLIC_WHATSAPP_NUMBER", "916394014604");
export const SUPPORT_EMAIL = "hello@homeserv.in";

/** Public site address used in sitemap, canonical links and Google structured data.
 * Set NEXT_PUBLIC_SITE_URL for a custom domain; on Vercel the production domain is detected automatically. */
const vercelProd = env("NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL", "") || env("VERCEL_PROJECT_PRODUCTION_URL", "");
export const SITE_URL = (env("NEXT_PUBLIC_SITE_URL", "") || (vercelProd ? `https://${vercelProd}` : "http://localhost:3000")).replace(/\/$/, "");
export const BRAND = "HomeServ";

/** Operating window: 9:00 AM → 12:30 AM next day. Slots are 30-minute starts. */
export const OPEN_MIN = 9 * 60; // 9:00 AM
export const CLOSE_MIN = 24 * 60 + 30; // 12:30 AM (next day)
export const SLOT_MIN = 30;
export const MIN_ADVANCE_MIN = 60;
export const MAX_ADVANCE_DAYS = 7;
export const FREE_CANCEL_BEFORE_MIN = 120;
export const LATE_CANCEL_FEE = 50;
/** A single booking never blocks a provider for more than this many minutes of the day. */
export const MAX_OCCUPANCY_MIN = 240;
/** Bookings accepted per slot for a category that has no professionals added yet (they wait for assignment). */
export const DEFAULT_SLOT_CAPACITY = 2;

export const GST_RATE = 0.18;
/** Visiting charge defaults (editable in Admin → Services): ₹149 within 3 km, then ₹10 per extra km, max ₹499. */
export const DEFAULT_VISIT = { base: 149, freeKm: 3, perKm: 10, max: 499 };
export const AUTO_DISCOUNT = { minOrder: 500, percent: 10, maxOff: 200 };

export const TZ = "Asia/Kolkata";
