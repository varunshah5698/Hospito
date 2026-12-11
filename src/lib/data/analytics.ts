import "server-only";
import { createClient } from "@/lib/supabase/server";
import { istHour } from "@/lib/utils";

export type AnalyticsFilters = {
  from: string;
  to: string;
  category: string;
  ward: string;
  hospitalId: string;
  status: string;
};

export type AnalyticsData = {
  filters: AnalyticsFilters;
  totals: {
    cases: number;
    completed: number;
    cancelled: number;
    active: number;
    medianDispatchMin: number | null;
    medianSceneToHospitalMin: number | null;
    medianHandoffMin: number | null;
    acknowledgementMin: number | null;
    rejectionCount: number;
    routeChangeCount: number;
    hazardDelayCount: number;
  };
  byDay: Array<{ day: string; count: number }>;
  byHour: Array<{ hour: string; count: number }>;
  byCategory: Array<{ category: string; count: number }>;
  byWard: Array<{ ward: string; count: number }>;
  byStatus: Array<{ status: string; count: number }>;
  readiness: Array<{ level: string; count: number }>;
  rejections: Array<{ reason: string; count: number }>;
  fleet: Array<{ operator: string; total: number; available: number }>;
  dataQuality: { simulated: number; manual: number; real: number; unknown: number };
  wardCoverage: Array<{ ward: string; hospitals: number; cases: number }>;
  definitions: Array<{ metric: string; definition: string }>;
};

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export async function getAnalytics(filters: AnalyticsFilters): Promise<AnalyticsData> {
  const supabase = await createClient();

  let q = supabase
    .from("emergency_cases")
    .select(
      "id, category, status, ward_code, created_at, triaged_at, matching_started_at, hospital_selected_at, ambulance_assigned_at, en_route_scene_at, patient_onboard_at, en_route_hospital_at, arrived_hospital_at, handoff_completed_at, closed_at, cancelled_at, destination_hospital_id, provenance",
    )
    .gte("created_at", filters.from)
    .lte("created_at", filters.to)
    .limit(2000);

  if (filters.category !== "all") q = q.eq("category", filters.category);
  if (filters.ward !== "all") q = q.eq("ward_code", filters.ward);
  if (filters.hospitalId !== "all") q = q.eq("destination_hospital_id", filters.hospitalId);
  if (filters.status !== "all") {
    if (filters.status === "active") {
      q = q.in("status", ["NEW", "TRIAGED", "MATCHING", "HOSPITAL_SELECTED", "AMBULANCE_ASSIGNED", "EN_ROUTE_TO_SCENE", "PATIENT_ONBOARD", "EN_ROUTE_TO_HOSPITAL", "ARRIVED", "BLOCKED", "REROUTING", "REQUIRES_REVIEW"]);
    } else if (filters.status === "completed") {
      q = q.in("status", ["HANDOFF_COMPLETED", "CLOSED"]);
    } else {
      q = q.eq("status", filters.status);
    }
  }

  const [{ data: cases }, { data: preAlerts }, { data: rejections }, { data: routeChanges }, { data: hazards }, { data: hospitals }, { data: fleet }] =
    await Promise.all([
      q,
      supabase.from("pre_alerts").select("id, status, created_at, acknowledged_at, accepted_at, hospital_id").gte("created_at", filters.from).lte("created_at", filters.to),
      supabase.from("emergency_assignments").select("rejection_reason, rejected_at").not("rejected_at", "is", null).gte("rejected_at", filters.from),
      supabase.from("route_change_events").select("id, reason, created_at").gte("created_at", filters.from).lte("created_at", filters.to),
      supabase.from("road_hazards").select("id, hazard_type, severity, status").eq("status", "active"),
      supabase.from("hospitals").select("id, ward_code, name").eq("is_active", true),
      supabase.from("ambulances").select("id, status, organizations(name)").eq("is_active", true),
    ]);

  const rows = cases ?? [];

  const dispatchTimes: number[] = [];
  const sceneToHospital: number[] = [];
  const handoffTimes: number[] = [];
  for (const c of rows) {
    if (c.created_at && c.ambulance_assigned_at) {
      const m = (new Date(c.ambulance_assigned_at).getTime() - new Date(c.created_at).getTime()) / 60000;
      if (m >= 0 && m < 240) dispatchTimes.push(m);
    }
    if (c.patient_onboard_at && c.arrived_hospital_at) {
      const m = (new Date(c.arrived_hospital_at).getTime() - new Date(c.patient_onboard_at).getTime()) / 60000;
      if (m >= 0 && m < 300) sceneToHospital.push(m);
    }
    if (c.arrived_hospital_at && c.handoff_completed_at) {
      const m = (new Date(c.handoff_completed_at).getTime() - new Date(c.arrived_hospital_at).getTime()) / 60000;
      if (m >= 0 && m < 300) handoffTimes.push(m);
    }
  }

  const ackTimes: number[] = [];
  for (const p of preAlerts ?? []) {
    if (p.created_at && p.acknowledged_at) {
      const m = (new Date(p.acknowledged_at).getTime() - new Date(p.created_at).getTime()) / 60000;
      if (m >= 0 && m < 600) ackTimes.push(m);
    }
  }

  // Series
  const dayMap = new Map<string, number>();
  const hourMap = new Map<string, number>();
  for (let i = 0; i < 24; i++) hourMap.set(String(i).padStart(2, "0"), 0);
  for (const c of rows) {
    const day = new Date(new Date(c.created_at).getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
    dayMap.set(day, (dayMap.get(day) ?? 0) + 1);
    const h = istHour(c.created_at);
    hourMap.set(h, (hourMap.get(h) ?? 0) + 1);
  }

  const catMap = new Map<string, number>();
  const wardMap = new Map<string, number>();
  const statusMap = new Map<string, number>();
  for (const c of rows) {
    catMap.set(c.category, (catMap.get(c.category) ?? 0) + 1);
    if (c.ward_code) wardMap.set(c.ward_code, (wardMap.get(c.ward_code) ?? 0) + 1);
    statusMap.set(c.status, (statusMap.get(c.status) ?? 0) + 1);
  }

  // Readiness distribution (current)
  const readinessMap = new Map<string, number>();
  await Promise.all(
    (hospitals ?? []).map(async (h) => {
      const { data } = await supabase.rpc("hospital_readiness", { p_hospital: h.id, p_requirements: [] });
      const level = (data as { level?: string } | null)?.level ?? "unknown";
      readinessMap.set(level, (readinessMap.get(level) ?? 0) + 1);
    }),
  );

  // Rejection reasons
  const rejMap = new Map<string, number>();
  for (const r of rejections ?? []) {
    const key = (r.rejection_reason ?? "Unspecified").slice(0, 80);
    rejMap.set(key, (rejMap.get(key) ?? 0) + 1);
  }

  // Fleet by operator
  const opMap = new Map<string, { total: number; available: number }>();
  for (const v of fleet ?? []) {
    const op = (v.organizations as unknown as { name?: string } | null)?.name ?? "Unassigned";
    const cur = opMap.get(op) ?? { total: 0, available: 0 };
    cur.total++;
    if (v.status === "available") cur.available++;
    opMap.set(op, cur);
  }

  // Ward coverage: hospitals vs cases per ward
  const coverage = new Map<string, { hospitals: number; cases: number }>();
  for (const h of hospitals ?? []) {
    if (!h.ward_code) continue;
    const cur = coverage.get(h.ward_code) ?? { hospitals: 0, cases: 0 };
    cur.hospitals++;
    coverage.set(h.ward_code, cur);
  }
  for (const [w, n] of wardMap) {
    const cur = coverage.get(w) ?? { hospitals: 0, cases: 0 };
    cur.cases = n;
    coverage.set(w, cur);
  }

  const provenanceCounts = { simulated: 0, manual: 0, real: 0, unknown: 0 };
  for (const c of rows) {
    const p = (c.provenance ?? "unknown") as keyof typeof provenanceCounts;
    if (p in provenanceCounts) provenanceCounts[p]++;
  }

  return {
    filters,
    totals: {
      cases: rows.length,
      completed: rows.filter((c) => ["HANDOFF_COMPLETED", "CLOSED"].includes(c.status)).length,
      cancelled: rows.filter((c) => c.status === "CANCELLED").length,
      active: rows.filter((c) => !["HANDOFF_COMPLETED", "CLOSED", "CANCELLED"].includes(c.status)).length,
      medianDispatchMin: median(dispatchTimes),
      medianSceneToHospitalMin: median(sceneToHospital),
      medianHandoffMin: median(handoffTimes),
      acknowledgementMin: median(ackTimes),
      rejectionCount: (rejections ?? []).length,
      routeChangeCount: (routeChanges ?? []).length,
      hazardDelayCount: (hazards ?? []).filter((h) => ["high", "impassable"].includes(h.severity)).length,
    },
    byDay: Array.from(dayMap, ([day, count]) => ({ day, count })).sort((a, b) => a.day.localeCompare(b.day)),
    byHour: Array.from(hourMap, ([hour, count]) => ({ hour, count })).sort((a, b) => a.hour.localeCompare(b.hour)),
    byCategory: Array.from(catMap, ([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count),
    byWard: Array.from(wardMap, ([ward, count]) => ({ ward, count })).sort((a, b) => b.count - a.count),
    byStatus: Array.from(statusMap, ([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count),
    readiness: Array.from(readinessMap, ([level, count]) => ({ level, count })),
    rejections: Array.from(rejMap, ([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
    fleet: Array.from(opMap, ([operator, v]) => ({ operator, ...v })),
    dataQuality: provenanceCounts,
    wardCoverage: Array.from(coverage, ([ward, v]) => ({ ward, ...v })).sort((a, b) => b.cases - a.cases),
    definitions: [
      { metric: "Dispatch-to-assignment", definition: "Minutes from case creation to an ambulance assignment being created. Not the same as call-to-arrival." },
      { metric: "Scene-to-hospital", definition: "Minutes from patient onboard to arrival at the receiving hospital." },
      { metric: "Handoff time", definition: "Minutes from hospital arrival to handoff being recorded by the receiving team." },
      { metric: "Acknowledgement time", definition: "Minutes from pre-alert sent to the receiving hospital acknowledging it." },
      { metric: "Readiness", definition: "Current level per hospital against the general template. Per-case readiness is computed at match time." },
    ],
  };
}
