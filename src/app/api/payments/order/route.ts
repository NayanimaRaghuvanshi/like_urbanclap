import { z } from "zod";
import { body, handle, ok } from "@/lib/api";
import { quoteFor } from "@/lib/bookings";
import { checkServiceable } from "@/lib/geo";
import { createOrder } from "@/lib/payments";

const S = z.object({
  items: z.array(z.object({ serviceId: z.string(), qty: z.number().int().min(1).max(10) })).min(1),
  promoCode: z.string().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const POST = (req: Request) =>
  handle(async () => {
    const b = await body(req, S);
    const distance = b.lat !== undefined && b.lng !== undefined ? checkServiceable({ lat: b.lat, lng: b.lng }).distanceM : undefined;
    const { quote } = quoteFor(b.items, b.promoCode || undefined, distance);
    return ok({ ...(await createOrder(quote.total)), total: quote.total });
  });
