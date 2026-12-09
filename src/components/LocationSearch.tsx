"use client";
import { useEffect, useRef, useState } from "react";
import { LOCALITIES } from "@/lib/catalog";
import { searchPlaces, type Place } from "@/lib/geocode";

/** Search box with suggestions; picking one moves the map pin there. */
export function LocationSearch({ onPick }: { onPick: (p: Place) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [active, setActive] = useState(-1);
  const ctrl = useRef<AbortController>();
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const term = q.trim();
    setErr("");
    if (term.length < 3) {
      setResults([]);
      return;
    }
    // Known nearby areas appear instantly; map results follow.
    const local: Place[] = LOCALITIES.filter((l) => l.name.toLowerCase().includes(term.toLowerCase()) || l.pin.startsWith(term)).slice(0, 3).map((l) => ({ label: l.name, detail: `Bengaluru ${l.pin}`, lat: l.lat, lng: l.lng, locality: l.name, pin: l.pin }));
    setResults(local);
    const t = setTimeout(async () => {
      ctrl.current?.abort();
      ctrl.current = new AbortController();
      setLoading(true);
      try {
        const remote = await searchPlaces(term, ctrl.current.signal);
        setResults([...local, ...remote.filter((r) => !local.some((l) => l.label === r.label))].slice(0, 7));
        if (!local.length && !remote.length) setErr("No places found — try a nearby landmark or your society name.");
      } catch (e) {
        if ((e as Error).name !== "AbortError") setErr(local.length ? "" : "Search isn't available right now — drag the pin on the map instead.");
      } finally {
        setLoading(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const pick = (p: Place) => {
    onPick(p);
    setQ(p.label);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div ref={wrap} className="relative scroll-mt-24">
      <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
        <span aria-hidden>🔍</span>
        <input
          className="min-h-[48px] w-full bg-transparent text-base text-ink placeholder:text-slate-400 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
          placeholder="Search your society, street or landmark"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => {
            setOpen(true);
            // On phones, lift the box to the top so suggestions aren't hidden by the keyboard or bottom bar.
            if (window.innerWidth < 768) setTimeout(() => wrap.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 250);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (!results.length) return;
            if (e.key === "ArrowDown") (e.preventDefault(), setActive((a) => Math.min(results.length - 1, a + 1)));
            if (e.key === "ArrowUp") (e.preventDefault(), setActive((a) => Math.max(0, a - 1)));
            if (e.key === "Enter") (e.preventDefault(), pick(results[Math.max(0, active)]));
          }}
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-autocomplete="list"
          aria-label="Search for your location"
        />
        {loading && <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-label="Searching" />}
        {q && !loading && (
          <button type="button" className="shrink-0 px-1 text-lg text-ink-muted" onClick={() => (setQ(""), setResults([]))} aria-label="Clear search">
            ×
          </button>
        )}
      </label>
      {open && (results.length > 0 || err) && (
        <ul className="absolute inset-x-0 top-full z-[500] mt-1 max-h-80 overflow-y-auto rounded-xl bg-white shadow-xl ring-1 ring-slate-200" role="listbox">
          {results.map((r, i) => (
            <li key={`${r.label}-${r.lat}-${i}`} role="option" aria-selected={i === active}>
              <button type="button" className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 ${i === active ? "bg-slate-50" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)}>
                <span className="mt-0.5" aria-hidden>📍</span>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{r.label}</span>
                  {r.detail && <span className="block truncate text-xs text-ink-muted">{r.detail}</span>}
                </span>
              </button>
            </li>
          ))}
          {err && <li className="px-4 py-3 text-sm text-ink-muted">{err}</li>}
          <li className="border-t border-slate-100 px-4 py-1.5 text-right text-[10px] text-slate-400">Search © OpenStreetMap contributors</li>
        </ul>
      )}
    </div>
  );
}
