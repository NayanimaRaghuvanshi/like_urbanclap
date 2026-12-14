import { z } from "zod";
import { body, fail, handle, ok } from "@/lib/api";
import { addPushSub, alertProvider, pushPublicKey, removePushSub } from "@/lib/push";
import { currentProId } from "@/lib/session";

export const dynamic = "force-dynamic";

export const GET = () =>
  handle(() => {
    if (!currentProId()) return fail("Please log in", 401);
    return ok({ publicKey: pushPublicKey() });
  });

const S = z.object({
  op: z.enum(["subscribe", "unsubscribe", "test"]),
  label: z.string().max(80).optional(),
  subscription: z.object({ endpoint: z.string().url().max(2000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) }).optional(),
  endpoint: z.string().max(2000).optional(),
});

/** A professional turns job alerts on/off for their phone. */
export const POST = (req: Request) =>
  handle(async () => {
    const providerId = currentProId();
    if (!providerId) return fail("Please log in", 401);
    const b = await body(req, S);
    if (b.op === "subscribe") {
      if (!b.subscription) return fail("Missing subscription");
      addPushSub({ endpoint: b.subscription.endpoint, keys: b.subscription.keys, label: b.label || "Phone", providerId });
      const r = await alertProvider(providerId, { title: "🔔 Job alerts are on", body: "You'll get a notification here whenever HomeServ assigns you a job.", url: "/pro", tag: "pro-test" });
      return ok({ ok: true, ...r });
    }
    if (b.op === "unsubscribe") {
      if (b.endpoint) removePushSub(b.endpoint);
      return ok({ ok: true });
    }
    const r = await alertProvider(providerId, { title: "🔔 Test alert from HomeServ", body: "Job alerts are working on this phone.", url: "/pro", tag: "pro-test" });
    return ok({ ok: true, ...r });
  });
