import "server-only";
import webpush from "web-push";
import { SITE_URL } from "./config";
import { db, mutate, type PushSub } from "./db";

/**
 * Booking alerts for the owner/staff via Web Push — no app or third-party account needed.
 * Keys come from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY, or are generated once and stored.
 */
function vapidKeys() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  const d = db();
  if (!d.vapid) mutate((x) => void (x.vapid = webpush.generateVAPIDKeys()));
  return db().vapid!;
}

export const pushPublicKey = () => vapidKeys().publicKey;

export function addPushSub(sub: Omit<PushSub, "createdAt">) {
  mutate((d) => {
    d.pushSubs = (d.pushSubs ?? []).filter((s) => s.endpoint !== sub.endpoint);
    d.pushSubs.push({ ...sub, createdAt: new Date().toISOString() });
  });
}

export function removePushSub(endpoint: string) {
  mutate((d) => void (d.pushSubs = (d.pushSubs ?? []).filter((s) => s.endpoint !== endpoint)));
}

export interface Alert {
  title: string;
  body: string;
  /** Path to open when the notification is tapped */
  url?: string;
  tag?: string;
}

/** Send an alert to every subscribed device. Never throws; removes subscriptions that have expired. */
async function pushTo(a: Alert, pick: (s: PushSub) => boolean): Promise<{ sent: number; failed: number }> {
  const subs = (db().pushSubs ?? []).filter(pick);
  if (!subs.length) return { sent: 0, failed: 0 };
  const { publicKey, privateKey } = vapidKeys();
  const subject = SITE_URL.startsWith("https://") ? SITE_URL : "mailto:hello@homeserv.in";
  const payload = JSON.stringify({ title: a.title, body: a.body, url: a.url ?? "/admin", tag: a.tag });
  const dead: string[] = [];
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { vapidDetails: { subject, publicKey, privateKey }, TTL: 60 * 60 * 24, urgency: "high" });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(s.endpoint);
        else console.error("[push]", code, (e as Error).message);
      }
    })
  );
  if (dead.length) mutate((d) => void (d.pushSubs = (d.pushSubs ?? []).filter((s) => !dead.includes(s.endpoint))));
  return { sent, failed: subs.length - sent };
}

/* ---------- WhatsApp alerts via CallMeBot (free, for messaging your own WhatsApp) ---------- */
const CALLMEBOT = process.env.CALLMEBOT_API_BASE || "https://api.callmebot.com";

export function waAlertText(a: Alert) {
  const link = SITE_URL.startsWith("http://localhost") ? "" : `\n👉 ${SITE_URL}${a.url ?? "/admin"}`;
  return `*${a.title}*\n${a.body}${link}`;
}

/** Send one WhatsApp message to a number linked with CallMeBot. Throws with a readable reason on failure. */
export async function sendWaAlert(phone: string, apikey: string, text: string) {
  const u = new URL(CALLMEBOT + "/whatsapp.php");
  u.searchParams.set("phone", phone.replace(/\D/g, ""));
  u.searchParams.set("text", text.slice(0, 1500));
  u.searchParams.set("apikey", apikey);
  const res = await fetch(u, { cache: "no-store" });
  const body = (await res.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!res.ok || /invalid|error|not allowed|wrong/i.test(body)) throw new Error(body.slice(0, 160) || `CallMeBot error ${res.status}`);
}

async function whatsappStaff(a: Alert): Promise<{ sent: number; failed: number }> {
  const list = db().settings.waAlerts ?? [];
  if (!list.length) return { sent: 0, failed: 0 };
  const text = waAlertText(a);
  let sent = 0;
  // CallMeBot allows roughly one message every few seconds per number; send to each number once.
  await Promise.all(
    list.map(async (w) => {
      try {
        await sendWaAlert(w.phone, w.apikey, text);
        sent++;
      } catch (e) {
        console.error("[wa-alert]", w.phone.slice(-4), (e as Error).message);
      }
    })
  );
  return { sent, failed: list.length - sent };
}

/** Alert the owner/staff on every channel they set up: phone/computer notifications and WhatsApp. Never throws. */
export async function alertStaff(a: Alert, onlyPushEndpoints?: string[]): Promise<{ sent: number; failed: number }> {
  if (onlyPushEndpoints) return pushTo(a, (s) => onlyPushEndpoints.includes(s.endpoint));
  const [p, w] = await Promise.all([pushTo(a, (s) => !s.providerId), whatsappStaff(a)]);
  return { sent: p.sent + w.sent, failed: p.failed + w.failed };
}

/* ---------- Professionals: job alerts ---------- */

/** Notify one professional on their phone (push) and WhatsApp (if they linked it). Never throws. */
export async function alertProvider(providerId: string, a: Alert): Promise<{ sent: number; failed: number }> {
  const p = db().providers.find((x) => x.id === providerId);
  if (!p) return { sent: 0, failed: 0 };
  const push = pushTo(a, (s) => s.providerId === providerId);
  const wa = p.waAlert
    ? sendWaAlert(p.waAlert.phone, p.waAlert.apikey, waAlertText(a)).then(
        () => ({ sent: 1, failed: 0 }),
        (e) => (console.error("[wa-alert pro]", (e as Error).message), { sent: 0, failed: 1 })
      )
    : Promise.resolve({ sent: 0, failed: 0 });
  const [x, y] = await Promise.all([push, wa]);
  return { sent: x.sent + y.sent, failed: x.failed + y.failed };
}
