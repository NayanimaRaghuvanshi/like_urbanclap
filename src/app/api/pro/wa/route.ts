import { z } from "zod";
import { body, fail, handle, normalizePhone, ok } from "@/lib/api";
import { mutate } from "@/lib/db";
import { alertProvider, sendWaAlert } from "@/lib/push";
import { currentProId } from "@/lib/session";

const S = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add"), phone: z.string().max(20), apikey: z.string().trim().min(3, "Paste the API key CallMeBot sent you").max(40) }),
  z.object({ op: z.literal("remove") }),
  z.object({ op: z.literal("test") }),
]);

/** A professional links their own WhatsApp (CallMeBot) for job alerts. */
export const POST = (req: Request) =>
  handle(async () => {
    const providerId = currentProId();
    if (!providerId) return fail("Please log in", 401);
    const b = await body(req, S);
    if (b.op === "add") {
      const phone = normalizePhone(b.phone);
      if (!phone) return fail("Enter a valid 10-digit WhatsApp number", 422);
      try {
        await sendWaAlert(phone, b.apikey, "✅ *HomeServ job alerts are on.*\nYou'll get a WhatsApp message here whenever a job is assigned to you.");
      } catch (e) {
        return fail(`CallMeBot didn't accept this number + key: ${(e as Error).message}. Check you sent the activation message from this WhatsApp number and copied the key exactly.`, 422);
      }
      mutate((d) => void (d.providers.find((p) => p.id === providerId)!.waAlert = { phone, apikey: b.apikey }));
      return ok({ ok: true });
    }
    if (b.op === "remove") {
      mutate((d) => void delete d.providers.find((p) => p.id === providerId)!.waAlert);
      return ok({ ok: true });
    }
    const r = await alertProvider(providerId, { title: "🔔 Test alert from HomeServ", body: "WhatsApp job alerts are working.", url: "/pro" });
    return ok({ ok: true, ...r });
  });
