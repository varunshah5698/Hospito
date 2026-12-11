import "server-only";
import { createClient } from "@/lib/supabase/server";

export type CaseListRow = {
  id: string;
  caseNumber: string;
  category: string;
  status: string;
  acuity: string;
  wardCode: string | null;
  locality: string | null;
  address: string | null;
  createdAt: string;
  updatedAt: string;
  hospitalName: string | null;
  ambulanceCallSign: string | null;
  etaAt: string | null;
  provenance: string;
};

export type CaseFilters = {
  q?: string;
  category?: string;
  status?: string;
  ward?: string;
  hospitalId?: string;
  from?: string;
  to?: string;
  limit?: number;
};

export async function getCases(filters: CaseFilters): Promise<CaseListRow[]> {
  const supabase = await createClient();
  let q = supabase
    .from("emergency_cases")
    .select(
      "id, case_number, category, status, acuity, ward_code, locality, incident_address, created_at, updated_at, current_eta_at, provenance, destination_hospital_id, current_ambulance_id, hospitals(name), ambulances(call_sign)",
    )
    .order("created_at", { ascending: false })
    .limit(filters.limit ?? 200);

  if (filters.category && filters.category !== "all") q = q.eq("category", filters.category);
  if (filters.status && filters.status !== "all") {
    if (filters.status === "active") {
      q = q.in("status", [
        "NEW", "TRIAGED", "MATCHING", "HOSPITAL_SELECTED", "AMBULANCE_ASSIGNED",
        "EN_ROUTE_TO_SCENE", "PATIENT_ONBOARD", "EN_ROUTE_TO_HOSPITAL", "ARRIVED",
        "BLOCKED", "REROUTING", "REQUIRES_REVIEW",
      ]);
    } else if (filters.status === "completed") {
      q = q.in("status", ["HANDOFF_COMPLETED", "CLOSED"]);
    } else {
      q = q.eq("status", filters.status);
    }
  }
  if (filters.ward && filters.ward !== "all") q = q.eq("ward_code", filters.ward);
  if (filters.hospitalId) q = q.eq("destination_hospital_id", filters.hospitalId);
  if (filters.from) q = q.gte("created_at", filters.from);
  if (filters.to) q = q.lte("created_at", filters.to);
  if (filters.q) q = q.ilike("case_number", `%${filters.q}%`);

  const { data } = await q;
  return (data ?? []).map((c) => ({
    id: c.id,
    caseNumber: c.case_number,
    category: c.category,
    status: c.status,
    acuity: c.acuity,
    wardCode: c.ward_code,
    locality: c.locality,
    address: c.incident_address,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
    hospitalName: (c.hospitals as unknown as { name?: string } | null)?.name ?? null,
    ambulanceCallSign: (c.ambulances as unknown as { call_sign?: string } | null)?.call_sign ?? null,
    etaAt: c.current_eta_at,
    provenance: c.provenance,
  }));
}

export async function getWards() {
  const supabase = await createClient();
  const { data } = await supabase.from("wards").select("code, name").order("code");
  return data ?? [];
}

/** Crew view: the case assigned to this user's ambulance. */
export async function getCrewAssignment(ambulanceIds: string[]) {
  if (ambulanceIds.length === 0) return null;
  const supabase = await createClient();

  const { data: assignment } = await supabase
    .from("ambulance_assignments")
    .select("id, case_id, status, eta_to_scene_minutes, created_at, accepted_at, ambulances(call_sign)")
    .in("ambulance_id", ambulanceIds)
    .in("status", ["pending_acceptance", "accepted"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!assignment) return null;

  const { data: c } = await supabase
    .from("emergency_cases")
    .select("id, case_number, category, acuity, status, incident_address, incident_landmark, locality, ward_code, description, reported_symptoms, current_eta_at, scene_eta_at, destination_hospital_id, hospitals(name, address, phone)")
    .eq("id", assignment.case_id)
    .maybeSingle();
  if (!c) return null;

  const { data: coords } = await supabase.rpc("case_coordinates", { p_case: c.id }).maybeSingle();
  const { data: destCoords } = c.destination_hospital_id
    ? await supabase.rpc("hospital_coordinates", { p_hospital: c.destination_hospital_id }).maybeSingle()
    : { data: null };

  const { data: preAlert } = await supabase
    .from("pre_alerts")
    .select("id, status, eta_at")
    .eq("case_id", c.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return {
    assignment: {
      id: assignment.id,
      status: assignment.status,
      etaToScene: assignment.eta_to_scene_minutes,
      callSign: (assignment.ambulances as unknown as { call_sign?: string } | null)?.call_sign ?? null,
    },
    case: {
      id: c.id,
      caseNumber: c.case_number,
      category: c.category,
      acuity: c.acuity,
      status: c.status,
      address: c.incident_address,
      landmark: c.incident_landmark,
      locality: c.locality,
      wardCode: c.ward_code,
      description: c.description,
      symptoms: c.reported_symptoms ?? [],
      etaAt: c.current_eta_at,
      sceneEtaAt: c.scene_eta_at,
      lat: (coords as { lat: number } | null)?.lat ?? null,
      lon: (coords as { lon: number } | null)?.lon ?? null,
    },
    destination: c.destination_hospital_id
      ? {
          id: c.destination_hospital_id,
          name: (c.hospitals as unknown as { name?: string } | null)?.name ?? "Hospital",
          address: (c.hospitals as unknown as { address?: string } | null)?.address ?? null,
          phone: (c.hospitals as unknown as { phone?: string } | null)?.phone ?? null,
          lat: (destCoords as { lat: number } | null)?.lat ?? null,
          lon: (destCoords as { lon: number } | null)?.lon ?? null,
        }
      : null,
    preAlert: preAlert ?? null,
  };
}
