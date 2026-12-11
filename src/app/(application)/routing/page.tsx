import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUser, canDispatch } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RoutingWorkspace } from "@/components/routing/routing-workspace";
import { Skeleton } from "@/components/ui";


// Authenticated, per-request screen: blocking is correct here.
export const instant = false;

export const metadata = { title: "Routing & hazards" };


async function Body({ canReport }: { canReport: boolean }) {
  const supabase = await createClient();

  const [{ data: hazardRows }, { data: corridorRows }] = await Promise.all([
    supabase
      .from("road_hazards")
      .select("id, hazard_type, severity, title, description, affected_radius_m, status, source, reported_by_label, reported_at, corridor_key, ward_code")
      .order("reported_at", { ascending: false })
      .limit(120),
    supabase.from("road_corridors").select("key, name, length_km"),
  ]);

  // Coordinates and corridor geometry come from PostGIS via small RPCs.
  const hazards = await Promise.all(
    (hazardRows ?? []).map(async (h) => {
      const { data } = await supabase.rpc("hazard_coordinates", { p_hazard: h.id }).maybeSingle();
      const c = data as { lat: number; lon: number } | null;
      return {
        id: h.id,
        type: h.hazard_type,
        severity: h.severity,
        title: h.title,
        description: h.description,
        lat: c?.lat ?? null,
        lon: c?.lon ?? null,
        radius: h.affected_radius_m,
        status: h.status,
        source: h.source,
        reportedBy: h.reported_by_label,
        reportedAt: h.reported_at,
        corridor: h.corridor_key,
        ward: h.ward_code,
      };
    }),
  );

  const corridors = await Promise.all(
    (corridorRows ?? []).map(async (c) => {
      const { data } = await supabase.rpc("corridor_geometry", { p_key: c.key }).maybeSingle();
      const coords = (data as { coordinates?: [number, number][] } | null)?.coordinates ?? null;
      return { key: c.key, name: c.name, lengthKm: c.length_km, geometry: coords };
    }),
  );

  return <RoutingWorkspace hazards={hazards} corridors={corridors} canReport={canReport} nowIso={new Date().toISOString()} />;
}

export default async function RoutingPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!canDispatch(user.roles) && !user.roles.includes("ambulance_crew")) redirect("/hospitals");

  return (
    <Suspense fallback={<Skeleton className="h-[600px] w-full" />}>
      <Body canReport={canDispatch(user.roles) || user.roles.includes("ambulance_crew")} />
    </Suspense>
  );
}
