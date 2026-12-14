import { z } from "zod";
import { body, fail, handle, ok } from "@/lib/api";
import { addReview, bookingView, cancelBooking, getBooking, rescheduleBooking } from "@/lib/bookings";
import { currentPhone, deviceBookings, isAdmin } from "@/lib/session";
import { alertStaff } from "@/lib/push";
import { notifyProviderJob } from "@/lib/jobAlerts";
import { dateLabel, slotLabel } from "@/lib/format";

export const dynamic = "force-dynamic";
type Ctx = { params: { id: string } };

function owned(id: string) {
  const b = getBooking(id);
  if (!b) return { error: fail("Booking not found", 404) };
  const phone = currentPhone();
  if (b.customerPhone !== phone && !deviceBookings().includes(b.id) && !isAdmin()) return { error: fail("Please log in with the mobile number used for this booking", 403) };
  return { b, phone: phone ?? b.customerPhone };
}

export const GET = (_req: Request, { params }: Ctx) =>
  handle(() => {
    const r = owned(params.id);
    if (r.error) return r.error;
    return ok({ booking: bookingView(r.b, "customer") });
  });

const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("reschedule"), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), slot: z.number().int() }),
  z.object({ action: z.literal("review"), rating: z.number().int().min(1).max(5), text: z.string().max(600).default("") }),
]);

export const POST = (req: Request, { params }: Ctx) =>
  handle(async () => {
    const r = owned(params.id);
    if (r.error) return r.error;
    const a = await body(req, Action);
    if (a.action === "cancel") {
      const cb = cancelBooking(params.id, "customer");
      await notifyProviderJob(cb.providerId, cb, "cancelled");
      await alertStaff({ title: `❌ Booking cancelled · ${params.id}`, body: `${r.b.customerName} cancelled ${dateLabel(r.b.date, { day: "numeric", month: "short" })}, ${slotLabel(r.b.slot)}`, url: `/admin?booking=${encodeURIComponent(params.id)}`, tag: params.id });
    }
    if (a.action === "reschedule") {
      const before = r.b.providerId;
      const rb = rescheduleBooking(params.id, a.date, a.slot);
      if (before && before !== rb.providerId) await notifyProviderJob(before, rb, "unassigned");
      await notifyProviderJob(rb.providerId, rb, before === rb.providerId ? "rescheduled" : "assigned");
      await alertStaff({ title: `🔁 Booking rescheduled · ${params.id}`, body: `${r.b.customerName} moved to ${dateLabel(a.date, { weekday: "short", day: "numeric", month: "short" })}, ${slotLabel(a.slot)}`, url: `/admin?booking=${encodeURIComponent(params.id)}`, tag: params.id });
    }
    if (a.action === "review") addReview(params.id, r.b.customerPhone, a.rating, a.text);
    return ok({ booking: bookingView(getBooking(params.id)!, "customer") });
  });
