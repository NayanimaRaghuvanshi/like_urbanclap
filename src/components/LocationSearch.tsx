"use client";
import { useEffect, useRef, useState } from "react";
import { LOCALITIES } from "@/lib/catalog";
import { searchPlaces, type Place } from "@/lib/geocode";

const localMatches = (term: string): Place[] =>
  LOCALITIES.filter((l) => l.name.toLowerCase().includes(term.toLowerCase()) || l.pin.startsWith(term))
    .slice(0, 3)
    .map((l) => ({ label: l.name, detail: `Bengaluru ${l.pin}`, lat: l.lat, lng: l.lng, locality: l.name, pin: l.pin }));

/**
 * Address search. Suggestions appear as you type; pressing Search/Enter does a thorough lookup
 * (handles full addresses) and moves the map to the best match.
 */
export function LocationSearch({ onPick }: { onPick: (p: Place) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [active, setActive] = useState(-1);
  const ctrl = useRef<AbortController>(); // as-you-type lookup
  const fullCtrl = useRef<AbortController>(); // Search button lookup
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const wrap = useRef<HTMLDivElement>(null);
  const picked = useRef<string | null>(null);

  // Suggestions while typing
  useEffect(() => {
    const term = q.trim();
    setErr("");
    if (term.length < 3 || term === picked.current) {
      if (term.length < 3) setResults([]);
      return;
    }
    const local = localMatches(term);
    setResults(local);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      ctrl.current?.abort();
      ctrl.current = new AbortController();
      setLoading(true);
      try {
        const remote = await searchPlaces(term, ctrl.current.signal);
        setResults([...local, ...remote.filter((r) => !local.some((l) => l.label === r.label))].slice(0, 7));
        if (!local.length && !remote.length) setErr("No match yet — press Search to look up the full address.");
      } catch (e) {
        if ((e as Error).name !== "AbortError") setErr(local.length ? "" : "Search is slow right now — press Search to try again, or drag the pin.");
      } finally {
        setLoading(false);
      }
    }, 400);
    return () => clearTimeout(timer.current);
  }, [q]);

  // If the customer typed a PIN code and the map doesn't know one for this place, use theirs.
  const withTypedPin = (p: Place): Place => (p.pin ? p : { ...p, pin: q.match(/\b\d{6}\b/)?.[0] });

  const pick = (p: Place) => {
    picked.current = p.label;
    onPick(withTypedPin(p));
    setQ(p.label);
    setOpen(false);
    setActive(-1);
  };

  /** Explicit search (button / Enter): thorough lookup, then jump to the best match. */
  async function searchNow() {
    const term = q.trim();
    if (active >= 0 && results[active]) return pick(results[active]);
    if (term.length < 3) return setErr("Type at least 3 letters"), setOpen(true);
    // Cancel any pending as-you-type lookup so it can't overwrite or cancel this search.
    clearTimeout(timer.current);
    ctrl.current?.abort();
    picked.current = term;
    fullCtrl.current?.abort();
    fullCtrl.current = new AbortController();
    setLoading(true);
    setErr("");
    try {
      const remote = await searchPlaces(term, fullCtrl.current.signal, true);
      const all = [...localMatches(term), ...remote];
      if (!all.length) {
        setResults([]);
        setErr("Couldn't find that address. Try your society or a nearby landmark with the area (e.g. “Sobha City, Thanisandra”), or drag the pin.");
        setOpen(true);
        return;
      }
      setResults(all.slice(0, 7));
      onPick(withTypedPin(all[0])); // move the map straight away; other matches stay in the list
      picked.current = term;
      setOpen(all.length > 1);
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setErr("Search isn't available right now — please drag the pin to your building instead.");
        setOpen(true);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div ref={wrap} className="relative scroll-mt-24">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          searchNow();
        }}
      >
        <label className="flex flex-1 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
          <span aria-hidden>🔍</span>
          <input
            className="min-h-[48px] w-full bg-transparent text-base text-ink placeholder:text-slate-400 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
            placeholder="Type your address, society or landmark"
            value={q}
            enterKeyHint="search"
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
              if (e.key === "ArrowUp") (e.preventDefault(), setActive((a) => Math.max(-1, a - 1)));
            }}
            role="combobox"
            aria-expanded={open && results.length > 0}
            aria-autocomplete="list"
            aria-label="Search for your location"
          />
          {loading && <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-label="Searching" />}
          {q && !loading && (
            <button type="button" className="shrink-0 px-1 text-lg text-ink-muted" onClick={() => (setQ(""), setResults([]), setErr(""), (picked.current = null))} aria-label="Clear search">
              ×
            </button>
          )}
        </label>
        <button className="btn-primary shrink-0" disabled={loading}>Search</button>
      </form>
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
