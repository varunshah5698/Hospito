import "server-only";
import { createClient } from "@/lib/supabase/server";

export type CaseDetail = {
  id: string;
  caseNumber: string;
  status: string;
  previousStatus: string | null;
  category: string;
  acuity: string;
  address: string | null;
  landmark: string | null;
  wardCode: string | null;
  locality: string | null;
  locationConfirmed: boolean;
  ageYears: number | null;
  ageGroup: string;
  sex: string;
  description: string | null;
  symptoms: string[];
  observations: string | null;
  ambulanceRequirement: string | null;
  requirementsConfirmed: boolean;
  destinationHospitalId: string | null;
  destinationApprovedAt: string | null;
  currentAmbulanceId: string | null;
  etaAt: string | null;
  sceneEtaAt: string | null;
  etaUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  reviewReason: string | null;
  cancelReason: string | null;
  provenance: string;
  isSimulated: boolean;
  milestones: Record<string, string | null>;
  lat: number | null;
  lon: number | null;
};

export async function getCaseDetail(caseId: string): Promise<CaseDetail | null> {
  const supabase = await createClient();
  const { data: c, error } = await supabase
    .from("emergency_cases")
    .select("*")
    .eq("id", caseId)
    .maybeSingle();
  if (error || !c) return null;

  const { data: coords } = await supabase.rpc("case_coordinates", { p_case: caseId }).maybeSingle();

  return {
    id: c.id,
    caseNumber: c.case_number,
    status: c.status,
    previousStatus: c.previous_status,
    category: c.category,
    acuity: c.acuity,
    address: c.incident_address,
    landmark: c.incident_landmark,
    wardCode: c.ward_code,
    locality: c.locality,
    locationConfirmed: c.location_confirmed,
    ageYears: c.patient_age_years,
    ageGroup: c.patient_age_group,
    sex: c.patient_sex,
    description: c.description,
    symptoms: c.reported_symptoms ?? [],
    observations: c.observations,
    ambulanceRequirement: c.ambulance_requirement,
    requirementsConfirmed: c.requirements_confirmed,
    destinationHospitalId: c.destination_hospital_id,
    destinationApprovedAt: c.destination_approved_at,
    currentAmbulanceId: c.current_ambulance_id,
    etaAt: c.current_eta_at,
    sceneEtaAt: c.scene_eta_at,
    etaUpdatedAt: c.eta_updated_at,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
    reviewReason: c.review_reason,
    cancelReason: c.cancel_reason,
    provenance: c.provenance,
    isSimulated: c.is_simulated,
    lat: (coords as { lat: number } | null)?.lat ?? null,
    lon: (coords as { lon: number } | null)?.lon ?? null,
    milestones: {
      triaged: c.triaged_at,
      matching: c.matching_started_at,
      hospitalSelected: c.hospital_selected_at,
      ambulanceAssigned: c.ambulance_assigned_at,
      enRouteScene: c.en_route_scene_at,
      atScene: c.at_scene_at,
      patientOnboard: c.patient_onboard_at,
      enRouteHospital: c.en_route_hospital_at,
      arrived: c.arrived_hospital_at,
      handoff: c.handoff_completed_at,
      closed: c.closed_at,
    },
  };
}

export type CaseRequirement = {
  key: string;
  label: string;
  kind: string;
  level: "essential" | "desirable";
  min: number;
  source: string;
  confirmed: boolean;
  rationale: string | null;
};

export async function getCaseRequirements(caseId: string): Promise<CaseRequirement[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("emergency_requirements")
    .select("capability_key, requirement_level, min_quantity, source, confirmed, capability_catalog(label, kind)")
    .eq("case_id", caseId);
  return (data ?? []).map((r) => {
    const cat = r.capability_catalog as unknown as { label: string; kind: string } | null;
    return {
      key: r.capability_key,
      label: cat?.label ?? r.capability_key,
      kind: cat?.kind ?? "facility",
      level: r.requirement_level as "essential" | "desirable",
      min: r.min_quantity,
      source: r.source,
      confirmed: r.confirmed,
      rationale: null,
    };
  });
}

export async function getCaseTimeline(caseId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("emergency_case_events")
    .select("id, event_type, from_status, to_status, actor_label, payload, created_at")
    .eq("case_id", caseId)
    .order("created_at", { ascending: true });
  return data ?? [];
}

export async function getCaseRoutes(caseId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("route_snapshots")
    .select("id, leg, provider, distance_m, duration_s, eta_at, traffic_aware, confidence, source, computed_at, is_current, note")
    .eq("case_id", caseId)
    .order("computed_at", { ascending: false });
  return data ?? [];
}

export async function getCasePreAlerts(caseId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("pre_alerts")
    .select("id, hospital_id, status, clinical_summary, required_facilities, required_specialists, ambulance_call_sign, eta_at, previous_eta_at, eta_updated_at, created_at, sent_at, acknowledged_at, accepted_at, preparing_at, ready_at, rejected_at, rejection_reason, hospitals(name)")
    .eq("case_id", caseId)
    .order("created_at", { ascending: false });
  return data ?? [];
}

export async function getCaseAssignments(caseId: string) {
  const supabase = await createClient();
  const [{ data: hospitalAssignments }, { data: ambulanceAssignments }, { data: handoff }] = await Promise.all([
    supabase
      .from("emergency_assignments")
      .select("id, hospital_id, status, rank, eligibility, eta_minutes, approved_at, confirmed_at, rejected_at, rejection_reason, hospitals(name, short_name)")
      .eq("case_id", caseId)
      .order("approved_at", { ascending: false }),
    supabase
      .from("ambulance_assignments")
      .select("id, ambulance_id, status, eta_to_scene_minutes, created_at, accepted_at, declined_at, decline_reason, ambulances(call_sign, vehicle_category)")
      .eq("case_id", caseId)
      .order("created_at", { ascending: false }),
    supabase.from("clinical_handoffs").select("*").eq("case_id", caseId).maybeSingle(),
  ]);
  return {
    hospitalAssignments: hospitalAssignments ?? [],
    ambulanceAssignments: ambulanceAssignments ?? [],
    handoff: handoff ?? null,
  };
}

export async function getAvailableAmbulances() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("ambulances")
    .select("id, call_sign, vehicle_category, status, base_name, gps_status, last_location_at, equipment")
    .eq("is_active", true)
    .order("call_sign");
  return data ?? [];
}

export async function getCaseVitals(caseId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("emergency_vitals")
    .select("*")
    .eq("case_id", caseId)
    .order("recorded_at", { ascending: false });
  return data ?? [];
}
