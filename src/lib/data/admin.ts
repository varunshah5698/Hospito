import "server-only";
import { createClient } from "@/lib/supabase/server";

export type AdminData = {
  users: Array<{
    id: string;
    email: string | null;
    fullName: string | null;
    roles: string[];
    isActive: boolean;
    isDemo: boolean;
    organization: string | null;
    hospital: string | null;
    createdAt: string;
  }>;
  organizations: Array<{ id: string; name: string; type: string; isSimulated: boolean }>;
  integrations: Array<{
    key: string;
    name: string;
    category: string;
    provider: string | null;
    status: string;
    lastSuccessAt: string | null;
    lastAttemptAt: string | null;
    lastError: string | null;
    notes: string | null;
  }>;
  audit: Array<{
    id: number;
    actorLabel: string | null;
    action: string;
    entityType: string;
    entityId: string | null;
    caseId: string | null;
    createdAt: string;
    before: unknown;
    after: unknown;
  }>;
  settings: Array<{ key: string; value: unknown; description: string | null; updatedAt: string }>;
  counts: {
    hospitals: number;
    ambulances: number;
    cases: number;
    users: number;
    hazards: number;
    preAlerts: number;
  };
  requirementTemplates: Array<{
    category: string;
    capabilityKey: string;
    level: string;
    min: number;
    validationStatus: string;
    rationale: string | null;
  }>;
};

export async function getAdminData(): Promise<AdminData> {
  const supabase = await createClient();

  const [
    { data: profiles }, { data: roles }, { data: orgs }, { data: hospitalUsers },
    { data: integrations }, { data: audit }, { data: settings }, { data: templates },
    hospitals, ambulances, cases, hazards, preAlerts,
  ] = await Promise.all([
    supabase.from("profiles").select("id, email, full_name, is_active, is_demo, organization_id, created_at, organizations(name)").order("created_at"),
    supabase.from("user_roles").select("user_id, role"),
    supabase.from("organizations").select("id, name, org_type, is_simulated").order("name"),
    supabase.from("hospital_users").select("user_id, hospital_id, hospitals(name)"),
    supabase.from("integrations").select("key, name, category, provider, status, last_success_at, last_attempt_at, last_error, notes").order("category"),
    supabase.from("audit_logs").select("id, actor_label, action, entity_type, entity_id, case_id, created_at, before, after").order("created_at", { ascending: false }).limit(60),
    supabase.from("platform_settings").select("key, value, description, updated_at").order("key"),
    supabase.from("requirement_templates").select("category, capability_key, requirement_level, min_quantity, validation_status, rationale").order("category"),
    supabase.from("hospitals").select("id", { count: "exact", head: true }),
    supabase.from("ambulances").select("id", { count: "exact", head: true }),
    supabase.from("emergency_cases").select("id", { count: "exact", head: true }),
    supabase.from("road_hazards").select("id", { count: "exact", head: true }),
    supabase.from("pre_alerts").select("id", { count: "exact", head: true }),
  ]);

  return {
    users: (profiles ?? []).map((p) => ({
      id: p.id,
      email: p.email,
      fullName: p.full_name,
      roles: (roles ?? []).filter((r) => r.user_id === p.id).map((r) => r.role),
      isActive: p.is_active,
      isDemo: p.is_demo,
      organization: (p.organizations as unknown as { name?: string } | null)?.name ?? null,
      hospital: (hospitalUsers ?? []).find((h) => h.user_id === p.id)?.hospitals
        ? ((hospitalUsers ?? []).find((h) => h.user_id === p.id)?.hospitals as unknown as { name?: string })?.name ?? null
        : null,
      createdAt: p.created_at,
    })),
    organizations: (orgs ?? []).map((o) => ({ id: o.id, name: o.name, type: o.org_type, isSimulated: o.is_simulated })),
    integrations: (integrations ?? []).map((i) => ({
      key: i.key,
      name: i.name,
      category: i.category,
      provider: i.provider,
      status: i.status,
      lastSuccessAt: i.last_success_at,
      lastAttemptAt: i.last_attempt_at,
      lastError: i.last_error,
      notes: i.notes,
    })),
    audit: (audit ?? []).map((a) => ({
      id: a.id,
      actorLabel: a.actor_label,
      action: a.action,
      entityType: a.entity_type,
      entityId: a.entity_id,
      caseId: a.case_id,
      createdAt: a.created_at,
      before: a.before,
      after: a.after,
    })),
    settings: (settings ?? []).map((s) => ({ key: s.key, value: s.value, description: s.description, updatedAt: s.updated_at })),
    counts: {
      hospitals: hospitals.count ?? 0,
      ambulances: ambulances.count ?? 0,
      cases: cases.count ?? 0,
      hazards: hazards.count ?? 0,
      preAlerts: preAlerts.count ?? 0,
      users: (profiles ?? []).length,
    },
    requirementTemplates: (templates ?? []).map((t) => ({
      category: t.category,
      capabilityKey: t.capability_key,
      level: t.requirement_level,
      min: t.min_quantity,
      validationStatus: t.validation_status,
      rationale: t.rationale,
    })),
  };
}
