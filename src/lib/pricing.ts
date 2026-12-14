import { AUTO_DISCOUNT, DEFAULT_VISIT, GST_RATE } from "./config.ts";
import type { BookingItem, Promo, Quote, VisitPricing } from "./types.ts";

export interface QuoteOptions {
  /** Consultation visits already include the visit — only the extra-distance part applies. */
  consultationOnly?: boolean;
  promo?: Promo | null;
  /** Distance of the service address from our base, in metres (unknown before the address step). */
  distanceM?: number;
  visit?: VisitPricing;
}

/** Visiting charge for a distance: base within the free radius, then per extra km (rounded up), capped. */
export function visitCharge(distanceM: number | undefined, cfg: VisitPricing = DEFAULT_VISIT, consultationOnly = false) {
  if (distanceM === undefined) return { charge: consultationOnly ? 0 : cfg.base, km: undefined, extraKm: 0, estimate: true };
  const km = Math.round((distanceM / 1000) * 10) / 10;
  const extraKm = Math.max(0, Math.ceil(distanceM / 1000 - cfg.freeKm - 1e-9));
  let charge = (consultationOnly ? 0 : cfg.base) + extraKm * cfg.perKm;
  if (cfg.max > 0) charge = Math.min(charge, cfg.max);
  return { charge, km, extraKm, estimate: false };
}

/**
 * Pricing rules
 *  - Visiting charge by distance from our base (default ₹149 within 3 km, +₹10/km after, max ₹499).
 *    Consultation-only carts pay just the extra-distance part.
 *  - Auto offer: 10% off orders above ₹500, max ₹200. A valid promo code replaces it if it gives more.
 *  - GST 18% on (subtotal + visiting − discount).
 */
export function computeQuote(items: Pick<BookingItem, "price" | "qty">[], opts: QuoteOptions = {}): Quote {
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const v = subtotal > 0 ? visitCharge(opts.distanceM, opts.visit ?? DEFAULT_VISIT, !!opts.consultationOnly) : { charge: 0, km: undefined, estimate: false };
  const visitingCharge = v.charge;

  let discount = 0;
  let discountLabel: string | undefined;
  if (subtotal > AUTO_DISCOUNT.minOrder) {
    discount = Math.min(AUTO_DISCOUNT.maxOff, Math.round((subtotal * AUTO_DISCOUNT.percent) / 100));
    discountLabel = `${AUTO_DISCOUNT.percent}% off above ₹${AUTO_DISCOUNT.minOrder}`;
  }
  const p = opts.promo;
  if (p && p.active && subtotal >= p.minOrder) {
    const promoOff = Math.min(p.maxOff, Math.round((subtotal * p.percent) / 100));
    if (promoOff > discount) {
      discount = promoOff;
      discountLabel = `Promo ${p.code}`;
    }
  }
  const taxable = Math.max(0, subtotal + visitingCharge - discount);
  const gst = Math.round(taxable * GST_RATE);
  return { subtotal, visitingCharge, visitingWaived: false, distanceKm: v.km, visitEstimate: v.estimate || undefined, discount, discountLabel, taxable, gst, total: taxable + gst };
}
