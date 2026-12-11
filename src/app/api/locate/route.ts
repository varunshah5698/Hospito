import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Resolves the BMC ward and nearest locality for a coordinate. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return NextResponse.json({ ward: null, locality: null }, { status: 400 });
  }

  const supabase = await createClient();
  const [{ data: ward }, { data: locality }] = await Promise.all([
    supabase.rpc("ward_at_point", { p_lat: lat, p_lon: lon }).maybeSingle(),
    supabase.rpc("locality_at_point", { p_lat: lat, p_lon: lon }).maybeSingle(),
  ]);

  return NextResponse.json({
    ward: (ward as { code: string; name: string } | null) ?? null,
    locality: (locality as { name: string } | null)?.name ?? null,
  });
}
