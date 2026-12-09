import "server-only";
import { getBooking } from "./bookings";
import { otpMode, sendOtpSms } from "./sms";

/**
 * Text the customer the code they'll need next: the START code when the professional sets off,
 * the END code once work has started. Only when an SMS provider (2Factor) is configured.
 * Returns true if an SMS was sent.
 */
export async function smsNextCode(bookingId: string, action: string): Promise<boolean> {
  if (otpMode() !== "sms") return false;
  const b = getBooking(bookingId);
  if (!b) return false;
  const code = action === "on_way" && b.status === "on_way" ? b.startOtp : action === "start" && b.status === "started" ? b.endOtp : null;
  if (!code) return false;
  try {
    await sendOtpSms(b.customerPhone, code);
    return true;
  } catch (e) {
    console.error("[job-code sms]", (e as Error).message);
    return false;
  }
}
