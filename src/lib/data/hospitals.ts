import "server-only";
import { createClient } from "@/lib/supabase/server";

export type HospitalSummary = {
  id: string;
  name: string;
  shortName: string | null;
  wardCode: string | null;
  locality: string | null;
  type: string;
  receivingStatus: string;
  receivingStatusProvenance: string;
  receivingUpdatedAt: string | null;
  feedType: string;
  verification: string;
  readiness: string;
  confidence: string;
  essentialFailures: number;
  essentialUnknown: number;
  icuAvailable: number | null;
  icuTotal: number | null;
  lastReportedAt: string | null;
  lat: number | null;
  lon: number | null;
  incomingCount: number;
};

export async function getHospitals(): Promise<HospitalSummary[]> {
  const supabase = await createClient();
  const [{ data: hospitals }, { data: resources }, { data: incoming }] = await Promise.all([
    supabase
      .from("hospitals")
      .select("id, name, short_name, ward_code, locality, hospital_type, receiving_status, receiving_status_provenance, receiving_status_updated_at, data_feed_type, verification_status, is_active")
      .eq("is_active", true)
      .order("name"),
    supabase.from("hospital_resources").select("hospital_id, available_count, total_count, reported_at").eq("resource_key", "icu_bed"),
    supabase.from("hospital_incoming_cases").select("hospital_id, status").eq("status", "expected"),
  ]);

  const rows = hospitals ?? [];
  const readiness = new Map<
    string,
    { level: string; confidence: string; last: string | null; ef: number; eu: number }
  >();
  await Promise.all(
    rows.map(async (h) => {
      const { data } = await supabase.rpc("hospital_readiness", { p_hospital: h.id, p_requirements: [] });
      if (data) {
        const d = data as { level: string; confidence: string; last_reported_at: string | null; essential_failures: number; essential_unknown: number };
        readiness.set(h.id, {
          level: d.level,
          confidence: d.confidence,
          last: d.last_reported_at,
          ef: d.essential_failures,
          eu: d.essential_unknown,
        });
      }
    }),
  );

  const coords = new Map<string, { lat: number; lon: number }>();
  await Promise.all(
    rows.map(async (h) => {
      const { data } = await supabase.rpc("hospital_coordinates", { p_hospital: h.id }).maybeSingle();
      if (data) coords.set(h.id, data as { lat: number; lon: number });
    }),
  );

  const incomingCounts = new Map<string, number>();
  for (const i of incoming ?? []) {
    incomingCounts.set(i.hospital_id, (incomingCounts.get(i.hospital_id) ?? 0) + 1);
  }

  return rows.map((h) => {
    const r = readiness.get(h.id);
    const res = resources?.find((x) => x.hospital_id === h.id);
    const c = coords.get(h.id);
    return {
      id: h.id,
      name: h.name,
      shortName: h.short_name,
      wardCode: h.ward_code,
      locality: h.locality,
      type: h.hospital_type,
      receivingStatus: h.receiving_status,
      receivingStatusProvenance: h.receiving_status_provenance,
      receivingUpdatedAt: h.receiving_status_updated_at,
      feedType: h.data_feed_type,
      verification: h.verification_status,
      readiness: r?.level ?? "unknown",
      confidence: r?.confidence ?? "unknown",
      essentialFailures: r?.ef ?? 0,
      essentialUnknown: r?.eu ?? 0,
      icuAvailable: res?.available_count ?? null,
      icuTotal: res?.total_count ?? null,
      lastReportedAt: r?.last ?? res?.reported_at ?? null,
      lat: c?.lat ?? null,
      lon: c?.lon ?? null,
      incomingCount: incomingCounts.get(h.id) ?? 0,
    };
  });
}

export type HospitalProfile = {
  hospital: {
    id: string;
    name: string;
    shortName: string | null;
    address: string | null;
    wardCode: string | null;
    locality: string | null;
    type: string;
    typeProvenance: string;
    phone: string | null;
    receivingStatus: string;
    receivingNote: string | null;
    receivingProvenance: string;
    receivingUpdatedAt: string | null;
    feedType: string;
    simFeedState: string;
    verification: string;
    freshnessMinutes: number;
    sourceName: string | null;
    sourceRef: string | null;
    sourceRetrievedAt: string | null;
    lat: number | null;
    lon: number | null;
  };
  readiness: {
    level: string;
    confidence: string;
    receivingFresh: boolean;
    lastReportedAt: string | null;
    essentialFailures: number;
    essentialUnknown: number;
    desirableFailures: number;
    items: Array<{
      key: string; level: string; kind: string; verdict: string; reason: string | null;
      provenance: string; verified: boolean; reported_at: string | null; available: number | null; total: number | null;
    }>;
  } | null;
  capabilities: Array<{ key: string; label: string; status: string; provenance: string; verified: boolean; reportedAt: string | null; note: string | null }>;
  resources: Array<{ key: string; label: string; available: number | null; total: number | null; provenance: string; verified: boolean; reportedAt: string | null }>;
  specialists: Array<{ key: string; label: string; status: string; provenance: string; verified: boolean; reportedAt: string | null; onDuty: number | null }>;
  equipment: Array<{ key: string; label: string; status: string; provenance: string; verified: boolean; reportedAt: string | null; available: number | null }>;
  incoming: Array<{ caseId: string; caseNumber: string; category: string; status: string; etaAt: string | null; preAlertStatus: string | null }>;
  history: Array<{ id: number; itemKey: string; table: string; oldValue: unknown; newValue: unknown; changedBy: string | null; changedAt: string; reason: string | null }>;
  snapshots: Array<{ capturedAt: string; level: string; icuAvailable: number | null; specialists: number | null }>;
  canEdit: boolean;
};

export async function getHospitalProfile(hospitalId: string): Promise<HospitalProfile | null> {
  const supabase = await createClient();
  const { data: h } = await supabase.from("hospitals").select("*").eq("id", hospitalId).maybeSingle();
  if (!h) return null;

  const [
    { data: caps }, { data: res }, { data: specs }, { data: equip },
    { data: incoming }, { data: history }, { data: snapshots }, { data: coords },
  ] = await Promise.all([
    supabase.from("hospital_capabilities").select("capability_key, status, provenance, verified, reported_at, note, capability_catalog(label)").eq("hospital_id", hospitalId),
    supabase.from("hospital_resources").select("resource_key, available_count, total_count, provenance, verified, reported_at, capability_catalog(label)").eq("hospital_id", hospitalId),
    supabase.from("hospital_specialists").select("specialty_key, status, provenance, verified, reported_at, on_duty_count, capability_catalog(label)").eq("hospital_id", hospitalId),
    supabase.from("hospital_equipment").select("equipment_key, status, provenance, verified, reported_at, available_count, capability_catalog(label)").eq("hospital_id", hospitalId),
    supabase
      .from("hospital_incoming_cases")
      .select("case_id, status, eta_at, pre_alert_id, emergency_cases(case_number, category), pre_alerts(status)")
      .eq("hospital_id", hospitalId)
      .in("status", ["expected", "arrived"]),
    supabase
      .from("hospital_update_log")
      .select("id, item_key, table_name, old_value, new_value, changed_by_label, changed_at, reason")
      .eq("hospital_id", hospitalId)
      .order("changed_at", { ascending: false })
      .limit(25),
    supabase
      .from("hospital_readiness_snapshots")
      .select("captured_at, overall_level, icu_available, specialists_available")
      .eq("hospital_id", hospitalId)
      .order("captured_at", { ascending: false })
      .limit(24),
    supabase.rpc("hospital_coordinates", { p_hospital: hospitalId }).maybeSingle(),
  ]);

  const { data: readinessRaw } = await supabase.rpc("hospital_readiness", {
    p_hospital: hospitalId,
    p_requirements: [],
  });

  const { data: { user } } = await supabase.auth.getUser();
  let canEdit = false;
  if (user) {
    const [{ data: roles }, { data: link }] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", user.id),
      supabase.from("hospital_users").select("hospital_id").eq("user_id", user.id).eq("hospital_id", hospitalId).maybeSingle(),
    ]);
    const isAdmin = (roles ?? []).some((r) => r.role === "super_admin");
    const isHospital = (roles ?? []).some((r) => ["hospital_admin", "hospital_emergency_team"].includes(r.role));
    canEdit = isAdmin || (isHospital && Boolean(link));
  }

  const c = coords as { lat: number; lon: number } | null;

  return {
    hospital: {
      id: h.id,
      name: h.name,
      shortName: h.short_name,
      address: h.address,
      wardCode: h.ward_code,
      locality: h.locality,
      type: h.hospital_type,
      typeProvenance: h.hospital_type_provenance,
      phone: h.phone,
      receivingStatus: h.receiving_status,
      receivingNote: h.receiving_status_note,
      receivingProvenance: h.receiving_status_provenance,
      receivingUpdatedAt: h.receiving_status_updated_at,
      feedType: h.data_feed_type,
      simFeedState: h.sim_feed_state,
      verification: h.verification_status,
      freshnessMinutes: h.freshness_threshold_minutes,
      sourceName: h.source_name,
      sourceRef: h.source_ref,
      sourceRetrievedAt: h.source_retrieved_at,
      lat: c?.lat ?? null,
      lon: c?.lon ?? null,
    },
    readiness: readinessRaw
      ? {
          level: (readinessRaw as { level: string }).level,
          confidence: (readinessRaw as { confidence: string }).confidence,
          receivingFresh: (readinessRaw as { receiving_fresh: boolean }).receiving_fresh,
          lastReportedAt: (readinessRaw as { last_reported_at: string | null }).last_reported_at,
          essentialFailures: (readinessRaw as { essential_failures: number }).essential_failures,
          essentialUnknown: (readinessRaw as { essential_unknown: number }).essential_unknown,
          desirableFailures: (readinessRaw as { desirable_failures: number }).desirable_failures,
          items: (readinessRaw as { items: HospitalProfile["readiness"] extends null ? never : NonNullable<HospitalProfile["readiness"]>["items"] }).items,
        }
      : null,
    capabilities: (caps ?? []).map((x) => ({
      key: x.capability_key,
      label: (x.capability_catalog as unknown as { label: string } | null)?.label ?? x.capability_key,
      status: x.status,
      provenance: x.provenance,
      verified: x.verified,
      reportedAt: x.reported_at,
      note: x.note,
    })),
    resources: (res ?? []).map((x) => ({
      key: x.resource_key,
      label: (x.capability_catalog as unknown as { label: string } | null)?.label ?? x.resource_key,
      available: x.available_count,
      total: x.total_count,
      provenance: x.provenance,
      verified: x.verified,
      reportedAt: x.reported_at,
    })),
    specialists: (specs ?? []).map((x) => ({
      key: x.specialty_key,
      label: (x.capability_catalog as unknown as { label: string } | null)?.label ?? x.specialty_key,
      status: x.status,
      provenance: x.provenance,
      verified: x.verified,
      reportedAt: x.reported_at,
      onDuty: x.on_duty_count,
    })),
    equipment: (equip ?? []).map((x) => ({
      key: x.equipment_key,
      label: (x.capability_catalog as unknown as { label: string } | null)?.label ?? x.equipment_key,
      status: x.status,
      provenance: x.provenance,
      verified: x.verified,
      reportedAt: x.reported_at,
      available: x.available_count,
    })),
    incoming: (incoming ?? []).map((x) => ({
      caseId: x.case_id,
      caseNumber: (x.emergency_cases as unknown as { case_number?: string } | null)?.case_number ?? "—",
      category: (x.emergency_cases as unknown as { category?: string } | null)?.category ?? "unknown",
      status: x.status,
      etaAt: x.eta_at,
      preAlertStatus: (x.pre_alerts as unknown as { status?: string } | null)?.status ?? null,
    })),
    history: (history ?? []).map((x) => ({
      id: x.id,
      itemKey: x.item_key,
      table: x.table_name,
      oldValue: x.old_value,
      newValue: x.new_value,
      changedBy: x.changed_by_label,
      changedAt: x.changed_at,
      reason: x.reason,
    })),
    snapshots: (snapshots ?? []).map((x) => ({
      capturedAt: x.captured_at,
      level: x.overall_level,
      icuAvailable: x.icu_available,
      specialists: x.specialists_available,
    })),
    canEdit,
  };
}
