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
export async function alertStaff(a: Alert, only?: string[]): Promise<{ sent: number; failed: number }> {
  const subs = (db().pushSubs ?? []).filter((s) => !only || only.includes(s.endpoint));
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
