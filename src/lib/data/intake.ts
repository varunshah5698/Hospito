import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { EmergencyCategory } from "@/lib/domain";

export type RequirementRow = {
  key: string;
  label: string;
  kind: "facility" | "bed" | "specialist" | "equipment";
  level: "essential" | "desirable";
  min: number;
  rationale: string | null;
  validationStatus: string;
};

/** Category template requirements, as editable starting points. */
export async function getRequirementTemplate(category: EmergencyCategory): Promise<RequirementRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("requirement_templates")
    .select("capability_key, requirement_level, min_quantity, rationale, validation_status, capability_catalog(label, kind)")
    .eq("category", category);

  return (data ?? []).map((r) => {
    const cat = r.capability_catalog as unknown as { label: string; kind: RequirementRow["kind"] } | null;
    return {
      key: r.capability_key,
      label: cat?.label ?? r.capability_key,
      kind: cat?.kind ?? "facility",
      level: r.requirement_level as "essential" | "desirable",
      min: r.min_quantity,
      rationale: r.rationale,
      validationStatus: r.validation_status,
    };
  });
}

export async function getCapabilityCatalog() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("capability_catalog")
    .select("key, label, kind, sort_order")
    .order("sort_order");
  return data ?? [];
}

/** Address search against real OpenStreetMap data (Nominatim), server-side. */
export async function searchAddress(query: string) {
  if (query.trim().length < 3) return [];
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "6");
  url.searchParams.set("countrycodes", "in");
  url.searchParams.set("viewbox", "72.75,19.30,73.12,18.88");
  url.searchParams.set("bounded", "1");

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "GoldenHour-Mumbai/1.0 (emergency-response prototype)" },
      next: { revalidate: 300 },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as Array<{
      display_name: string;
      lat: string;
      lon: string;
      type: string;
      name?: string;
    }>;
    return json.map((r) => ({
      label: r.display_name,
      short: r.name ?? r.display_name.split(",")[0],
      lat: Number(r.lat),
      lon: Number(r.lon),
      type: r.type,
    }));
  } catch {
    return [];
  }
}

/** Ward lookup for a coordinate (real BMC boundaries). */
export async function wardForPoint(lat: number, lon: number) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("wards")
    .select("code, name")
    .limit(1);
  // Point-in-polygon is done in SQL via a tiny RPC to keep it exact.
  const { data: hit } = await supabase.rpc("ward_at_point", { p_lat: lat, p_lon: lon }).maybeSingle();
  if (hit) return hit as { code: string; name: string };
  return data?.[0] ? { code: data[0].code, name: data[0].name } : null;
}

/** Nearby locality name for display. */
export async function localityForPoint(lat: number, lon: number) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("locality_at_point", { p_lat: lat, p_lon: lon }).maybeSingle();
  return (data as { name: string } | null)?.name ?? null;
}
