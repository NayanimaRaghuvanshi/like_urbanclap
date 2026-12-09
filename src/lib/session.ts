import "server-only";
import { cookies } from "next/headers";
import crypto from "node:crypto";
import { db, mutate, storedSecret } from "./db";

const COOKIE = "hs_session";
const ADMIN_COOKIE = "hs_admin";
const PRO_COOKIE = "hs_pro";

/** Signing secret: SESSION_SECRET if set, otherwise a random one generated once and stored (never guessable). */
function serverSecret(): string {
  return process.env.SESSION_SECRET || storedSecret();
}
const SECRET = () => serverSecret() + "-homeserv-session";
const hmac = (v: string) => crypto.createHmac("sha256", SECRET()).update(v).digest("hex").slice(0, 40);

/** Customer session = signed cookie (no server-side state, so it works across serverless instances). */
export function createSession(phone: string) {
  const v = `${phone}.${Date.now()}`;
  cookies().set(COOKIE, `${v}.${hmac(v)}`, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30, secure: process.env.NODE_ENV === "production" });
}

export function currentPhone(): string | undefined {
  const t = cookies().get(COOKIE)?.value;
  if (!t) return;
  const i = t.lastIndexOf(".");
  const v = t.slice(0, i);
  const sig = t.slice(i + 1);
  const expected = hmac(v);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return;
  return v.split(".")[0];
}

export function logout() {
  cookies().delete(COOKIE);
}

/* ----- Bookings made on this device (used when no OTP/SMS provider is configured) ----- */
const DEVICE = "hs_dev";
export function deviceBookings(): string[] {
  const t = cookies().get(DEVICE)?.value;
  if (!t) return [];
  const i = t.lastIndexOf(".");
  const v = t.slice(0, i);
  if (hmac("dev:" + v) !== t.slice(i + 1)) return [];
  return v.split(",").filter(Boolean);
}
export function addDeviceBooking(id: string) {
  const v = [id, ...deviceBookings().filter((x) => x !== id)].slice(0, 30).join(",");
  cookies().set(DEVICE, `${v}.${hmac("dev:" + v)}`, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365, secure: process.env.NODE_ENV === "production" });
}

/* ----- Admin password: ADMIN_PASSWORD env, else one set from the dashboard, else the default "admin123" ----- */
const DEFAULT_ADMIN_PASSWORD = "admin123";

export function adminPasswordSource(): "env" | "dashboard" | "default" {
  if (process.env.ADMIN_PASSWORD) return "env";
  return db().settings.adminPass ? "dashboard" : "default";
}

function hashPassword(pw: string, salt = crypto.randomBytes(16).toString("hex")) {
  return `scrypt$${salt}$${crypto.scryptSync(pw, salt, 32).toString("hex")}`;
}

function checkPassword(given: string): boolean {
  const src = adminPasswordSource();
  if (src === "dashboard") {
    const [, salt, hash] = db().settings.adminPass!.split("$");
    const a = Buffer.from(hashPassword(given, salt).split("$")[2], "hex");
    const b = Buffer.from(hash, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const pw = src === "env" ? process.env.ADMIN_PASSWORD! : DEFAULT_ADMIN_PASSWORD;
  const a = Buffer.from(given);
  const b = Buffer.from(pw);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Token changes whenever the password changes, so old admin logins stop working. */
function adminToken() {
  const src = adminPasswordSource();
  const pwMaterial = src === "env" ? process.env.ADMIN_PASSWORD! : src === "dashboard" ? db().settings.adminPass! : DEFAULT_ADMIN_PASSWORD;
  return crypto.createHmac("sha256", serverSecret()).update("homeserv-admin|" + pwMaterial).digest("hex");
}
export function adminLogin(password: string): boolean {
  if (!checkPassword(password)) return false;
  cookies().set(ADMIN_COOKIE, adminToken(), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12, secure: process.env.NODE_ENV === "production" });
  return true;
}
export const isAdmin = () => {
  const v = cookies().get(ADMIN_COOKIE)?.value;
  const t = adminToken();
  return !!v && v.length === t.length && crypto.timingSafeEqual(Buffer.from(v), Buffer.from(t));
};
export const adminLogout = () => cookies().delete(ADMIN_COOKIE);

/** Change the dashboard password (not possible when ADMIN_PASSWORD is set in the environment). Logs everyone else out. */
export function changeAdminPassword(current: string, next: string): string | null {
  if (adminPasswordSource() === "env") return "The password is set in Vercel (ADMIN_PASSWORD). Change it there, or delete that variable to manage the password here.";
  if (!checkPassword(current)) return "Current password is wrong";
  if (next.length < 10) return "Use at least 10 characters";
  if (next === DEFAULT_ADMIN_PASSWORD) return "Choose a different password";
  mutate((d) => void (d.settings.adminPass = hashPassword(next)));
  cookies().set(ADMIN_COOKIE, adminToken(), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12, secure: process.env.NODE_ENV === "production" });
  return null;
}

/* ----- Provider dashboard (phone + PIN; HMAC-signed provider id) ----- */
function sign(v: string) {
  const secret = serverSecret() + "-pro";
  return v + "." + crypto.createHmac("sha256", secret).update(v).digest("hex").slice(0, 32);
}
export function proLogin(providerId: string) {
  cookies().set(PRO_COOKIE, sign(providerId), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
}
export function currentProId(): string | undefined {
  const v = cookies().get(PRO_COOKIE)?.value;
  if (!v) return;
  const id = v.slice(0, v.lastIndexOf("."));
  return sign(id) === v ? id : undefined;
}
export const proLogout = () => cookies().delete(PRO_COOKIE);
