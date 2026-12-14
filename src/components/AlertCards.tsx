"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, useToast } from "./store";

function urlB64ToUint8Array(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const fmt = (n: string) => n.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2");

/**
 * Phone/computer notifications (Web Push). `endpoint` is the API that stores subscriptions:
 * "/api/admin/push" for the owner, "/api/pro/push" for a professional.
 */
export function PushAlertsCard({
  endpoint: apiPath,
  devices,
  what = "new booking",
  appName = "HS Admin",
}: {
  endpoint: string;
  devices: number;
  what?: string;
  appName?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [state, setState] = useState<"checking" | "unsupported" | "ios-install" | "blocked" | "off" | "on">("checking");
  const [endpoint, setEndpoint] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState(ios && !standalone ? "ios-install" : "unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.getSubscription();
      setEndpoint(sub?.endpoint);
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function enable() {
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState(perm === "denied" ? "blocked" : "off");
        return;
      }
      const { publicKey } = await api<{ publicKey: string }>(apiPath);
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(publicKey) }));
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const label = /android/i.test(navigator.userAgent) ? "Android phone" : /iphone|ipad/i.test(navigator.userAgent) ? "iPhone" : "Computer";
      const r = await api<{ sent: number }>(apiPath, { json: { op: "subscribe", subscription: { endpoint: json.endpoint, keys: json.keys }, label } });
      setEndpoint(json.endpoint);
      setState("on");
      toast(r.sent ? "Alerts on — you should see a test notification now" : "Alerts on", "ok");
      router.refresh();
    } catch (e) {
      toast((e as Error).message || "Couldn't turn on alerts", "err");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      await sub?.unsubscribe();
      await api(apiPath, { json: { op: "unsubscribe", endpoint: endpoint ?? sub?.endpoint } });
      setState("off");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const tone = state === "on" ? "border-success/40 bg-success-50" : "border-secondary/40 bg-secondary-50";
  return (
    <div className={`mt-4 flex flex-wrap items-center gap-3 rounded-2xl border p-4 text-sm ${tone}`}>
      <span className="text-2xl">{state === "on" ? "🔔" : "🔕"}</span>
      <div className="min-w-[200px] flex-1">
        <p className="font-semibold">{state === "on" ? "Alerts are ON for this phone" : `Get a notification for every ${what}`}</p>
        <p className="text-ink-muted">
          {state === "checking" && "Checking this device…"}
          {state === "on" && "They pop up here even when this page is closed."}
          {state === "off" && "Turn on alerts on each phone or computer that should be notified."}
          {state === "blocked" && "Notifications are blocked for this site. Allow them in your browser's site settings (🔒 icon next to the address), then reload."}
          {state === "ios-install" && `On iPhone: tap Share ⬆️ → “Add to Home Screen”, open ${appName} from your home screen, log in, then tap Turn on alerts.`}
          {state === "unsupported" && "This browser can't show notifications. Use Chrome on Android or a computer."}
          {devices > 0 && ` · ${devices} device${devices > 1 ? "s" : ""} receiving alerts`}
        </p>
      </div>
      {state === "off" && <button className="btn-primary" disabled={busy} onClick={enable}>{busy ? "Turning on…" : "🔔 Turn on alerts"}</button>}
      {state === "on" && (
        <div className="flex gap-2">
          <button className="btn-outline btn-sm" disabled={busy} onClick={async () => { const r = await api<{ sent: number }>(apiPath, { json: { op: "test", endpoint } }); toast(r.sent ? "Test sent" : "Couldn't reach this device — try turning alerts off and on", r.sent ? "ok" : "err"); }}>Send test</button>
          <button className="btn-ghost btn-sm" disabled={busy} onClick={disable}>Turn off</button>
        </div>
      )}
    </div>
  );
}

/** WhatsApp alerts via CallMeBot (free; each person links their own WhatsApp once). */
export function WhatsAppAlertsCard({
  numbers,
  onAdd,
  onRemove,
  onTest,
  what = "new booking, cancellation and reschedule",
  multiple = true,
}: {
  numbers: string[];
  onAdd: (phone: string, apikey: string) => Promise<boolean>;
  onRemove: (phone: string) => Promise<unknown>;
  onTest: () => Promise<unknown>;
  what?: string;
  multiple?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const on = numbers.length > 0;
  return (
    <div className={`mt-3 rounded-2xl border p-4 text-sm ${on ? "border-success/40 bg-success-50" : "border-secondary/40 bg-secondary-50"}`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-2xl">💬</span>
        <div className="min-w-[200px] flex-1">
          <p className="font-semibold">{on ? "WhatsApp alerts are ON" : "Get alerts on WhatsApp"}</p>
          <p className="text-ink-muted">{on ? `Sending to ${numbers.map(fmt).join(", ")}` : `A WhatsApp message for every ${what}. Free, 2-minute setup.`}</p>
        </div>
        <div className="flex gap-2">
          {on && <button className="btn-outline btn-sm" disabled={busy} onClick={async () => { setBusy(true); await onTest(); setBusy(false); }}>Send test</button>}
          <button className={on ? "btn-ghost btn-sm" : "btn-primary"} onClick={() => setOpen((v) => !v)}>{open ? "Close" : on ? (multiple ? "Add / remove numbers" : "Change") : "💬 Set up WhatsApp alerts"}</button>
        </div>
      </div>
      {open && (
        <div className="mt-4 grid gap-4 rounded-xl bg-white p-4 md:grid-cols-2">
          <ol className="list-decimal space-y-2 pl-5 text-ink">
            <li>
              Open{" "}
              <a className="font-semibold text-primary underline" href="https://www.callmebot.com/blog/free-api-whatsapp-messages/" target="_blank" rel="noopener noreferrer">CallMeBot&apos;s WhatsApp page</a>{" "}
              and save the phone number it shows in your contacts.
            </li>
            <li>From the WhatsApp that should get alerts, send that contact: <b>I allow callmebot to send me messages</b></li>
            <li>Within a minute you&apos;ll get a reply with your <b>API key</b> (a number like 123456).</li>
            <li>Enter your WhatsApp number and that key here, then tap <b>Save</b>. You&apos;ll get a confirmation message straight away.</li>
          </ol>
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              const okk = await onAdd(phone, key.trim());
              setBusy(false);
              if (okk) (setPhone(""), setKey(""), setOpen(false));
            }}
          >
            <label className="block"><span className="label">Your WhatsApp number</span>
              <div className="flex gap-2"><span className="input flex w-14 shrink-0 items-center justify-center text-ink-muted">+91</span><input className="input" inputMode="numeric" placeholder="10-digit number" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} /></div>
            </label>
            <label className="block"><span className="label">CallMeBot API key</span><input className="input" placeholder="e.g. 123456" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" /></label>
            <button className="btn-primary w-full" disabled={busy || phone.length !== 10 || key.trim().length < 3}>{busy ? "Checking…" : "Save & send confirmation"}</button>
            {numbers.length > 0 && (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {numbers.map((n) => (
                  <li key={n} className="flex items-center justify-between px-3 py-2">
                    <span>{fmt(n)}</span>
                    <button type="button" className="text-xs font-semibold text-danger" onClick={() => confirm(`Stop WhatsApp alerts to ${n}?`) && onRemove(n)}>Remove</button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-ink-muted">CallMeBot is a free third-party service; messages may occasionally be delayed.</p>
          </form>
        </div>
      )}
    </div>
  );
}
