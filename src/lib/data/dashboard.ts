import "server-only";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ACTIVE_CASE_STATUSES } from "@/lib/domain";
import { istHour } from "@/lib/utils";

export type Kpi = {
  key: string;
  label: string;
  value: number | null;
  unit?: string;
  window: string;
  comparison: { label: string; delta: number | null } | null;
  hint: string;
  href: string;
};

export type ActivityItem = {
  id: number;
  caseId: string;
  caseNumber: string;
  eventType: string;
  actorLabel: string | null;
  createdAt: string;
  fromStatus: string | null;
  toStatus: string | null;
};

export type AlertItem = {
  id: string;
  kind: "no_confirmation" | "capacity" | "stale" | "blocked" | "delayed";
  severity: "critical" | "warning";
  title: string;
  detail: string;
  caseId?: string;
  hospitalId?: string;
  href: string;
  at: string;
};

export type DashboardData = {
  kpis: Kpi[];
  activeCases: Array<{
    id: string;
    caseNumber: string;
    category: string;
    status: string;
    acuity: string;
    wardCode: string | null;
    locality: string | null;
    createdAt: string;
    hospitalName: string | null;
    ambulanceCallSign: string | null;
    etaAt: string | null;
    lat: number | null;
    lon: number | null;
  }>;
  hospitals: Array<{
    id: string;
    name: string;
    shortName: string | null;
    wardCode: string | null;
    locality: string | null;
    type: string;
    receivingStatus: string;
    readiness: string;
    confidence: string;
    icuAvailable: number | null;
    icuTotal: number | null;
    lastReportedAt: string | null;
    lat: number;
    lon: number;
  }>;
  ambulances: Array<{
    id: string;
    callSign: string;
    status: string;
    category: string;
    gpsStatus: string;
    lastLocationAt: string | null;
    lat: number | null;
    lon: number | null;
    baseName: string | null;
    currentCaseId: string | null;
  }>;
  activity: ActivityItem[];
  alerts: AlertItem[];
  charts: {
    byHour: Array<{ hour: string; count: number }>;
    byCategory: Array<{ category: string; count: number }>;
    byWard: Array<{ ward: string; count: number }>;
    readiness: Array<{ level: string; count: number }>;
    fleet: Array<{ status: string; count: number }>;
  };
  generatedAt: string;
};

const DAY = 24 * 60 * 60 * 1000;

export async function getDashboardData(nowMs?: number): Promise<DashboardData> {
  // Request-time work. The caller supplies the clock so this function has no
  // hidden time dependency of its own.
  await connection();
  const supabase = await createClient();
  const now = nowMs ?? Date.now();
  const since24h = new Date(now - DAY).toISOString();
  const prev24h = new Date(now - 2 * DAY).toISOString();

  const [
    activeCasesRes,
    hospitalsRes,
    resourcesRes,
    ambulancesRes,
    activityRes,
    recentCasesRes,
    prevCasesRes,
    pendingAlertsRes,
    dispatchTimesRes,
  ] = await Promise.all([
    supabase
      .from("emergency_cases")
      .select(
        "id, case_number, category, status, acuity, ward_code, locality, created_at, current_eta_at, destination_hospital_id, current_ambulance_id",
      )
      .in("status", ACTIVE_CASE_STATUSES)
      .order("created_at", { ascending: false })
      .limit(60),
    supabase
      .from("hospitals")
      .select("id, name, short_name, ward_code, locality, hospital_type, receiving_status, verification_status, freshness_threshold_minutes, receiving_status_updated_at")
      .eq("is_active", true),
    supabase.from("hospital_resources").select("hospital_id, resource_key, available_count, total_count, reported_at").eq("resource_key", "icu_bed"),
    supabase
      .from("ambulances")
      .select("id, call_sign, status, vehicle_category, gps_status, last_location_at, base_name, current_case_id")
      .eq("is_active", true),
    supabase
      .from("emergency_case_events")
      .select("id, case_id, event_type, actor_label, created_at, from_status, to_status, emergency_cases(case_number)")
      .order("created_at", { ascending: false })
      .limit(24),
    supabase
      .from("emergency_cases")
      .select("id, category, ward_code, created_at, status")
      .gte("created_at", since24h),
    supabase
      .from("emergency_cases")
      .select("id", { count: "exact", head: true })
      .gte("created_at", prev24h)
      .lt("created_at", since24h),
    supabase
      .from("pre_alerts")
      .select("id, case_id, hospital_id, status, created_at, eta_at, emergency_cases(case_number), hospitals(name)")
      .in("status", ["SENT", "DELIVERED", "ACKNOWLEDGED"])
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("emergency_cases")
      .select("created_at, ambulance_assigned_at")
      .not("ambulance_assigned_at", "is", null)
      .gte("created_at", since24h)
      .limit(200),
  ]);

  const activeCases = activeCasesRes.data ?? [];
  const hospitals = hospitalsRes.data ?? [];
  const resources = resourcesRes.data ?? [];
  const ambulances = ambulancesRes.data ?? [];
  const recentCases = recentCasesRes.data ?? [];

  // Readiness per hospital (batched RPC would be nicer; this is a small network).
  const readinessByHospital = new Map<string, { level: string; confidence: string; last: string | null }>();
  await Promise.all(
    hospitals.map(async (h) => {
      const { data } = await supabase.rpc("hospital_readiness", { p_hospital: h.id, p_requirements: [] });
      if (data) {
        readinessByHospital.set(h.id, {
          level: (data as { level: string }).level,
          confidence: (data as { confidence: string }).confidence,
          last: (data as { last_reported_at: string | null }).last_reported_at,
        });
      }
    }),
  );

  // Coordinates
  const hospitalCoords = new Map<string, { lat: number; lon: number }>();
  await Promise.all(
    hospitals.map(async (h) => {
      const { data } = await supabase.rpc("hospital_coordinates", { p_hospital: h.id }).maybeSingle();
      if (data) hospitalCoords.set(h.id, data as { lat: number; lon: number });
    }),
  );

  const ambulanceCoords = new Map<string, { lat: number; lon: number }>();
  await Promise.all(
    ambulances.map(async (a) => {
      const { data } = await supabase.rpc("ambulance_coordinates", { p_ambulance: a.id }).maybeSingle();
      if (data) ambulanceCoords.set(a.id, data as { lat: number; lon: number });
    }),
  );

  const caseCoords = new Map<string, { lat: number; lon: number }>();
  await Promise.all(
    activeCases.map(async (c) => {
      const { data } = await supabase.rpc("case_coordinates", { p_case: c.id }).maybeSingle();
      if (data) caseCoords.set(c.id, data as { lat: number; lon: number });
    }),
  );

  const hospitalName = new Map(hospitals.map((h) => [h.id, h.short_name ?? h.name]));
  const ambCallSign = new Map(ambulances.map((a) => [a.id, a.call_sign]));

  // ---- KPIs ----
  const available = ambulances.filter((a) => a.status === "available").length;
  const enRoute = ambulances.filter((a) =>
    ["assigned", "en_route_to_scene", "transporting"].includes(a.status),
  ).length;
  const readyHospitals = hospitals.filter((h) => {
    const r = readinessByHospital.get(h.id);
    return r && (r.level === "ready" || r.level === "limited");
  }).length;
  const pendingConfirmations = (pendingAlertsRes.data ?? []).length;

  const dispatchDeltas = (dispatchTimesRes.data ?? [])
    .map((c) => {
      if (!c.ambulance_assigned_at) return null;
      return (new Date(c.ambulance_assigned_at).getTime() - new Date(c.created_at).getTime()) / 60000;
    })
    .filter((v): v is number => v !== null && v >= 0 && v < 240);
  const avgDispatch = dispatchDeltas.length
    ? Math.round((dispatchDeltas.reduce((a, b) => a + b, 0) / dispatchDeltas.length) * 10) / 10
    : null;

  const todayCount = recentCases.length;
  const prevCount = prevCasesRes.count ?? 0;

  const kpis: Kpi[] = [
    {
      key: "active",
      label: "Active emergencies",
      value: activeCases.length,
      window: "Right now",
      comparison: prevCount > 0 ? { label: "vs previous 24 h", delta: todayCount - prevCount } : null,
      hint: "Cases that have not reached handoff or been cancelled.",
      href: "/case-tracking?status=active",
    },
    {
      key: "available",
      label: "Ambulances available",
      value: available,
      window: "Right now",
      comparison: null,
      hint: "Vehicles reporting available with a location update in the last 15 minutes.",
      href: "/ambulances?status=available",
    },
    {
      key: "enroute",
      label: "Ambulances committed",
      value: enRoute,
      window: "Right now",
      comparison: null,
      hint: "Assigned, en route to scene, or transporting.",
      href: "/ambulances?status=committed",
    },
    {
      key: "ready",
      label: "Hospitals reporting capacity",
      value: readyHospitals,
      unit: `/ ${hospitals.length}`,
      window: "Last 30 min",
      comparison: null,
      hint: "Hospitals whose reported readiness is ready or limited and within the freshness window.",
      href: "/hospitals",
    },
    {
      key: "pending",
      label: "Pending hospital confirmations",
      value: pendingConfirmations,
      window: "Right now",
      comparison: null,
      hint: "Pre-alerts sent but not yet accepted by the receiving hospital.",
      href: "/pre-alerts",
    },
    {
      key: "dispatch",
      label: "Average dispatch-to-assignment",
      value: avgDispatch,
      unit: "min",
      window: "Last 24 h",
      comparison: null,
      hint: dispatchDeltas.length
        ? `Measured across ${dispatchDeltas.length} cases with an ambulance assignment.`
        : "No cases with an ambulance assignment in the last 24 hours.",
      href: "/analytics",
    },
  ];

  // ---- Alerts ----
  const alerts: AlertItem[] = [];
  for (const pa of pendingAlertsRes.data ?? []) {
    const ageMin = (now - new Date(pa.created_at).getTime()) / 60000;
    if (ageMin > 10) {
      alerts.push({
        id: `pa-${pa.id}`,
        kind: "no_confirmation",
        severity: ageMin > 20 ? "critical" : "warning",
        title: "No confirmation from receiving hospital",
        detail: `${(pa as { emergency_cases?: { case_number?: string } }).emergency_cases?.case_number ?? "Case"} · ${
          (pa as { hospitals?: { name?: string } }).hospitals?.name ?? "hospital"
        } · waiting ${Math.round(ageMin)} min`,
        caseId: pa.case_id,
        hospitalId: pa.hospital_id,
        href: `/pre-alerts`,
        at: pa.created_at,
      });
    }
  }
  for (const h of hospitals) {
    const r = readinessByHospital.get(h.id);
    if (!r) continue;
    if (r.level === "stale" || r.level === "unknown") {
      alerts.push({
        id: `stale-${h.id}`,
        kind: "stale",
        severity: "warning",
        title: "Readiness data is stale",
        detail: `${h.short_name ?? h.name} has not reported capacity within its freshness window.`,
        hospitalId: h.id,
        href: `/hospitals/${h.id}`,
        at: h.receiving_status_updated_at ?? new Date().toISOString(),
      });
    }
    if (h.receiving_status === "diverting" || h.receiving_status === "closed") {
      alerts.push({
        id: `cap-${h.id}`,
        kind: "capacity",
        severity: "critical",
        title: "Hospital not accepting emergencies",
        detail: `${h.short_name ?? h.name} is ${h.receiving_status}.`,
        hospitalId: h.id,
        href: `/hospitals/${h.id}`,
        at: h.receiving_status_updated_at ?? new Date().toISOString(),
      });
    }
  }
  for (const c of activeCases) {
    if (c.status === "BLOCKED") {
      alerts.push({
        id: `blocked-${c.id}`,
        kind: "blocked",
        severity: "critical",
        title: "Route blocked",
        detail: `${c.case_number} is blocked and needs a routing decision.`,
        caseId: c.id,
        href: `/emergencies/${c.id}`,
        at: c.created_at,
      });
    }
    if (c.status === "REQUIRES_REVIEW") {
      alerts.push({
        id: `review-${c.id}`,
        kind: "delayed",
        severity: "warning",
        title: "Case requires review",
        detail: `${c.case_number} was flagged for dispatcher review.`,
        caseId: c.id,
        href: `/emergencies/${c.id}`,
        at: c.created_at,
      });
    }
  }
  alerts.sort((a, b) => (a.severity === b.severity ? +new Date(b.at) - +new Date(a.at) : a.severity === "critical" ? -1 : 1));

  // ---- Charts ----
  const hourBuckets = new Map<string, number>();
  for (let i = 23; i >= 0; i--) {
    hourBuckets.set(istHour(new Date(now - i * 60 * 60 * 1000).toISOString()), 0);
  }
  for (const c of recentCases) {
    const h = istHour(c.created_at);
    if (hourBuckets.has(h)) hourBuckets.set(h, (hourBuckets.get(h) ?? 0) + 1);
  }

  const catCounts = new Map<string, number>();
  for (const c of recentCases) catCounts.set(c.category, (catCounts.get(c.category) ?? 0) + 1);

  const wardCounts = new Map<string, number>();
  for (const c of recentCases) {
    if (!c.ward_code) continue;
    wardCounts.set(c.ward_code, (wardCounts.get(c.ward_code) ?? 0) + 1);
  }

  const readinessCounts = new Map<string, number>();
  for (const h of hospitals) {
    const lvl = readinessByHospital.get(h.id)?.level ?? "unknown";
    readinessCounts.set(lvl, (readinessCounts.get(lvl) ?? 0) + 1);
  }

  const fleetCounts = new Map<string, number>();
  for (const a of ambulances) fleetCounts.set(a.status, (fleetCounts.get(a.status) ?? 0) + 1);

  return {
    kpis,
    activeCases: activeCases.map((c) => ({
      id: c.id,
      caseNumber: c.case_number,
      category: c.category,
      status: c.status,
      acuity: c.acuity,
      wardCode: c.ward_code,
      locality: c.locality,
      createdAt: c.created_at,
      hospitalName: c.destination_hospital_id ? hospitalName.get(c.destination_hospital_id) ?? null : null,
      ambulanceCallSign: c.current_ambulance_id ? ambCallSign.get(c.current_ambulance_id) ?? null : null,
      etaAt: c.current_eta_at,
      lat: caseCoords.get(c.id)?.lat ?? null,
      lon: caseCoords.get(c.id)?.lon ?? null,
    })),
    hospitals: hospitals.map((h) => {
      const r = readinessByHospital.get(h.id);
      const icu = resources.find((x) => x.hospital_id === h.id);
      const c = hospitalCoords.get(h.id);
      return {
        id: h.id,
        name: h.name,
        shortName: h.short_name,
        wardCode: h.ward_code,
        locality: h.locality,
        type: h.hospital_type,
        receivingStatus: h.receiving_status,
        readiness: r?.level ?? "unknown",
        confidence: r?.confidence ?? "unknown",
        icuAvailable: icu?.available_count ?? null,
        icuTotal: icu?.total_count ?? null,
        lastReportedAt: r?.last ?? icu?.reported_at ?? null,
        lat: c?.lat ?? 0,
        lon: c?.lon ?? 0,
      };
    }),
    ambulances: ambulances.map((a) => {
      const c = ambulanceCoords.get(a.id);
      return {
        id: a.id,
        callSign: a.call_sign,
        status: a.status,
        category: a.vehicle_category,
        gpsStatus: a.gps_status,
        lastLocationAt: a.last_location_at,
        lat: c?.lat ?? null,
        lon: c?.lon ?? null,
        baseName: a.base_name,
        currentCaseId: a.current_case_id,
      };
    }),
    activity: (activityRes.data ?? []).map((e) => ({
      id: e.id,
      caseId: e.case_id,
      caseNumber: (e as { emergency_cases?: { case_number?: string } }).emergency_cases?.case_number ?? "—",
      eventType: e.event_type,
      actorLabel: e.actor_label,
      createdAt: e.created_at,
      fromStatus: e.from_status,
      toStatus: e.to_status,
    })),
    alerts: alerts.slice(0, 12),
    charts: {
      byHour: Array.from(hourBuckets, ([hour, count]) => ({ hour, count })),
      byCategory: Array.from(catCounts, ([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count),
      byWard: Array.from(wardCounts, ([ward, count]) => ({ ward, count })).sort((a, b) => b.count - a.count).slice(0, 8),
      readiness: Array.from(readinessCounts, ([level, count]) => ({ level, count })),
      fleet: Array.from(fleetCounts, ([status, count]) => ({ status, count })),
    },
    generatedAt: new Date().toISOString(),
  };
}
