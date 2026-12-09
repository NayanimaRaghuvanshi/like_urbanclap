"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { categoryBySlug } from "@/lib/catalog";
import { durationLabel, inr } from "@/lib/format";
import { POPULAR_SEARCHES, searchServices } from "@/lib/serviceSearch";
import type { Service } from "@/lib/types";

/** "What do you need help with?" — searches every service as you type. */
export function ServiceSearch({ services, dark = false }: { services: Service[]; dark?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const hits = useMemo(() => searchServices(q, services, 7), [q, services]);
  const go = (s: Service) => router.push(`/services/${s.category}?service=${encodeURIComponent(s.id)}`);
  const all = () => q.trim() && router.push(`/services?q=${encodeURIComponent(q.trim())}`);

  return (
    <div className="w-full max-w-xl">
      <form
        className="relative"
        onSubmit={(e) => {
          e.preventDefault();
          if (active >= 0 && hits[active]) go(hits[active].service);
          else all();
        }}
      >
        <div className="flex gap-2 rounded-2xl bg-white p-2 shadow-xl ring-1 ring-slate-200">
          <label className="flex flex-1 items-center gap-2 pl-2">
            <span aria-hidden>🔍</span>
            <input
              className="min-h-[44px] w-full bg-transparent text-base text-ink placeholder:text-slate-400 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
              placeholder="What do you need? e.g. tap leaking, fan, PVC panel"
              value={q}
              onChange={(e) => (setQ(e.target.value), setOpen(true), setActive(-1))}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 150)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") (e.preventDefault(), setActive((a) => Math.min(hits.length - 1, a + 1)));
                if (e.key === "ArrowUp") (e.preventDefault(), setActive((a) => Math.max(-1, a - 1)));
                if (e.key === "Escape") setOpen(false);
              }}
              role="combobox"
              aria-expanded={open && hits.length > 0}
              aria-autocomplete="list"
              aria-label="Search for a service"
            />
          </label>
          <button className="btn-primary h-11">Search</button>
        </div>
        {open && q.trim().length >= 2 && (
          <ul className="absolute inset-x-0 top-full z-30 mt-2 max-h-[60vh] overflow-y-auto rounded-2xl bg-white text-ink shadow-xl ring-1 ring-slate-200" role="listbox">
            {hits.map(({ service: s }, i) => {
              const c = categoryBySlug(s.category);
              return (
                <li key={s.id} role="option" aria-selected={i === active}>
                  <button type="button" className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 ${i === active ? "bg-slate-50" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => go(s)}>
                    <span className="text-2xl" aria-hidden>{c?.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{s.name.replace(/^PACKAGE: /, "📦 ")}</span>
                      <span className="block truncate text-xs text-ink-muted">{c?.shortName} · {durationLabel(s.durationMin)}{s.isConsultation ? " · home visit" : ""}</span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold">{inr(s.price)}{s.unit ?? ""}</span>
                  </button>
                </li>
              );
            })}
            {hits.length === 0 && <li className="px-4 py-3 text-sm text-ink-muted">No matching service. Try another word, or call us — we&apos;ll help.</li>}
            {hits.length > 0 && (
              <li className="border-t border-slate-100">
                <button type="button" className="w-full px-4 py-2.5 text-left text-sm font-semibold text-primary hover:bg-slate-50" onMouseDown={(e) => e.preventDefault()} onClick={all}>
                  See all results for “{q.trim()}” →
                </button>
              </li>
            )}
          </ul>
        )}
      </form>
      <div className={`mt-3 flex flex-wrap gap-2 text-xs ${dark ? "text-slate-300" : "text-ink-muted"}`}>
        <span className="py-1">Popular:</span>
        {POPULAR_SEARCHES.slice(0, 5).map((p) => (
          <button key={p} type="button" className={`rounded-full px-3 py-1 ${dark ? "bg-white/10 hover:bg-white/20" : "bg-slate-100 hover:bg-slate-200"}`} onClick={() => router.push(`/services?q=${encodeURIComponent(p)}`)}>
            {p}
          </button>
        ))}
      </div>
    </div>
  );
}
