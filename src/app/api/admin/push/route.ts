import { z } from "zod";
import { body, fail, handle, ok } from "@/lib/api";
import { addPushSub, alertStaff, pushPublicKey, removePushSub } from "@/lib/push";
import { isAdmin } from "@/lib/session";

export const dynamic = "force-dynamic";

export const GET = () =>
  handle(() => {
    if (!isAdmin()) return fail("Admin login required", 401);
    return ok({ publicKey: pushPublicKey() });
  });

const Sub = z.object({
  op: z.enum(["subscribe", "unsubscribe", "test"]),
  label: z.string().max(80).optional(),
  subscription: z.object({ endpoint: z.string().url().max(2000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) }).optional(),
  endpoint: z.string().max(2000).optional(),
});

export const POST = (req: Request) =>
  handle(async () => {
    if (!isAdmin()) return fail("Admin login required", 401);
    const b = await body(req, Sub);
    if (b.op === "subscribe") {
      if (!b.subscription) return fail("Missing subscription");
      addPushSub({ endpoint: b.subscription.endpoint, keys: b.subscription.keys, label: b.label || "Device" });
      const r = await alertStaff({ title: "🔔 Booking alerts are on", body: "You'll get a notification here for every new booking.", tag: "hs-test" }, [b.subscription.endpoint]);
      return ok({ ok: true, ...r });
    }
    if (b.op === "unsubscribe") {
      if (b.endpoint) removePushSub(b.endpoint);
      return ok({ ok: true });
    }
    const r = await alertStaff({ title: "🔔 Test alert from HomeServ", body: "Notifications are working on this device.", tag: "hs-test" }, b.endpoint ? [b.endpoint] : undefined);
    return ok({ ok: true, ...r });
  });
