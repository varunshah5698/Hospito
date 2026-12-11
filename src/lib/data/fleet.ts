import "server-only";
import { createClient } from "@/lib/supabase/server";

export type FleetVehicle = {
  id: string;
  callSign: string;
  registration: string | null;
  category: string;
  status: string;
  statusNote: string | null;
  baseName: string | null;
  gpsStatus: string;
  lastLocationAt: string | null;
  lastLocationSource: string | null;
  accuracy: number | null;
  lat: number | null;
  lon: number | null;
  operator: string | null;
  crew: Array<{ name: string; role: string; phone: string | null }>;
  currentCaseId: string | null;
  currentCaseNumber: string | null;
  destination: string | null;
  equipment: string[];
};

export async function getFleet(): Promise<FleetVehicle[]> {
  const supabase = await createClient();
  const [{ data: vehicles }, { data: crews }, { data: cases }] = await Promise.all([
    supabase
      .from("ambulances")
      .select("id, call_sign, registration, vehicle_category, status, status_note, base_name, gps_status, last_location_at, last_location_source, last_location_accuracy_m, current_case_id, equipment, organizations(name)")
      .eq("is_active", true)
      .order("call_sign"),
    supabase.from("ambulance_crews").select("ambulance_id, member_name, crew_role, phone").eq("is_active", true),
    supabase.from("emergency_cases").select("id, case_number, destination_hospital_id, hospitals(name)").not("current_ambulance_id", "is", null),
  ]);

  const coords = new Map<string, { lat: number; lon: number }>();
  await Promise.all(
    (vehicles ?? []).map(async (v) => {
      const { data } = await supabase.rpc("ambulance_coordinates", { p_ambulance: v.id }).maybeSingle();
      if (data) coords.set(v.id, data as { lat: number; lon: number });
    }),
  );

  return (vehicles ?? []).map((v) => {
    const c = coords.get(v.id);
    const activeCase = cases?.find((x) => x.id === v.current_case_id);
    return {
      id: v.id,
      callSign: v.call_sign,
      registration: v.registration,
      category: v.vehicle_category,
      status: v.status,
      statusNote: v.status_note,
      baseName: v.base_name,
      gpsStatus: v.gps_status,
      lastLocationAt: v.last_location_at,
      lastLocationSource: v.last_location_source,
      accuracy: v.last_location_accuracy_m,
      lat: c?.lat ?? null,
      lon: c?.lon ?? null,
      operator: (v.organizations as unknown as { name?: string } | null)?.name ?? null,
      crew: (crews ?? [])
        .filter((x) => x.ambulance_id === v.id)
        .map((x) => ({ name: x.member_name, role: x.crew_role, phone: x.phone })),
      currentCaseId: v.current_case_id,
      currentCaseNumber: activeCase?.case_number ?? null,
      destination: (activeCase?.hospitals as unknown as { name?: string } | null)?.name ?? null,
      equipment: v.equipment ?? [],
    };
  });
}

export type PreAlertInboxRow = {
  id: string;
  caseId: string;
  caseNumber: string;
  category: string;
  acuity: string;
  status: string;
  hospitalId: string;
  hospitalName: string;
  etaAt: string | null;
  previousEtaAt: string | null;
  createdAt: string;
  acknowledgedAt: string | null;
  acceptedAt: string | null;
  preparingAt: string | null;
  readyAt: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  requiredFacilities: string[];
  requiredSpecialists: string[];
  ambulanceCallSign: string | null;
  clinicalSummary: string | null;
  caseStatus: string;
};

export async function getPreAlerts(scope: { hospitalIds: string[]; all: boolean }): Promise<PreAlertInboxRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from("pre_alerts")
    .select(
      "id, case_id, hospital_id, status, eta_at, previous_eta_at, created_at, acknowledged_at, accepted_at, preparing_at, ready_at, rejected_at, rejection_reason, required_facilities, required_specialists, ambulance_call_sign, clinical_summary, hospitals(name), emergency_cases(case_number, category, acuity, status)",
    )
    .order("created_at", { ascending: false })
    .limit(80);

  if (!scope.all) {
    if (scope.hospitalIds.length === 0) return [];
    query = query.in("hospital_id", scope.hospitalIds);
  }

  const { data } = await query;
  return (data ?? []).map((p) => {
    const c = p.emergency_cases as unknown as { case_number?: string; category?: string; acuity?: string; status?: string } | null;
    return {
      id: p.id,
      caseId: p.case_id,
      caseNumber: c?.case_number ?? "—",
      category: c?.category ?? "unknown",
      acuity: c?.acuity ?? "unknown",
      status: p.status,
      hospitalId: p.hospital_id,
      hospitalName: (p.hospitals as unknown as { name?: string } | null)?.name ?? "—",
      etaAt: p.eta_at,
      previousEtaAt: p.previous_eta_at,
      createdAt: p.created_at,
      acknowledgedAt: p.acknowledged_at,
      acceptedAt: p.accepted_at,
      preparingAt: p.preparing_at,
      readyAt: p.ready_at,
      rejectedAt: p.rejected_at,
      rejectionReason: p.rejection_reason,
      requiredFacilities: p.required_facilities ?? [],
      requiredSpecialists: p.required_specialists ?? [],
      ambulanceCallSign: p.ambulance_call_sign,
      clinicalSummary: p.clinical_summary,
      caseStatus: c?.status ?? "—",
    };
  });
}
