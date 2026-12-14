import { NextResponse } from "next/server";
import { geocode, reverseGeocode } from "@/lib/geocodeServer";

export const dynamic = "force-dynamic";

/** Address search for the booking map. GET ?q=…[&full=1]  or  GET ?lat=…&lng=… */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const lat = Number(u.searchParams.get("lat"));
  const lng = Number(u.searchParams.get("lng"));
  if (u.searchParams.has("lat")) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return NextResponse.json({ error: "Invalid location" }, { status: 400 });
    return NextResponse.json({ place: await reverseGeocode(lat, lng) }, { headers: { "Cache-Control": "public, max-age=3600" } });
  }
  const q = (u.searchParams.get("q") ?? "").trim().slice(0, 200);
  if (q.length < 3) return NextResponse.json({ places: [] });
  const places = await geocode(q, u.searchParams.get("full") === "1");
  return NextResponse.json({ places }, { headers: { "Cache-Control": "public, max-age=600" } });
}
