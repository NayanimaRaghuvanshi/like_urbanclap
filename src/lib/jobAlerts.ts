import "server-only";
import { categoryBySlug } from "./catalog";
import { db } from "./db";
import { dateLabel, inr, slotLabel } from "./format";
import { alertProvider } from "./push";
import type { Booking } from "./types";

type Kind = "assigned" | "unassigned" | "cancelled" | "rescheduled";

/** Tell the professional about a job change. Safe to call without awaiting errors (never throws). */
export async function notifyProviderJob(providerId: string | undefined, b: Booking, kind: Kind) {
  if (!providerId) return;
  const when = `${dateLabel(b.date, { weekday: "short", day: "numeric", month: "short" })}, ${slotLabel(b.slot)}`;
  const what = b.items.map((i) => i.name + (i.qty > 1 ? ` × ${i.qty}` : "")).join(", ");
  const where = [b.address.building, b.address.locality].filter(Boolean).join(", ");
  const head = {
    assigned: `🆕 New job · ${categoryBySlug(b.category)?.shortName ?? ""} · ${when}`,
    unassigned: `↩️ Job removed · ${when}`,
    cancelled: `❌ Job cancelled · ${when}`,
    rescheduled: `🔁 Job moved to ${when}`,
  }[kind];
  const body =
    kind === "assigned" || kind === "rescheduled"
      ? `${what}\n📍 ${where}\n💰 ${b.paymentStatus === "paid" ? "Paid online" : `Collect ${inr(b.quote.total)}`}\nOpen the app → I'm on the way → ask the customer for the START code.`
      : `${what}\n📍 ${where}\n${kind === "unassigned" ? "This job was given to another professional." : "No need to go."}`;
  await alertProvider(providerId, { title: head, body, url: "/pro", tag: `job-${b.id}` });
}

export const providerName = (id?: string) => (id ? db().providers.find((p) => p.id === id)?.name : undefined);
