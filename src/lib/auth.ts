import "server-only";
import { createClient } from "@/lib/supabase/server";

export type AppRole =
  | "super_admin"
  | "dispatcher"
  | "ambulance_crew"
  | "hospital_admin"
  | "hospital_emergency_team"
  | "family";

export type SessionUser = {
  id: string;
  email: string | null;
  fullName: string | null;
  roles: AppRole[];
  primaryRole: AppRole | null;
  hospitalIds: string[];
  ambulanceIds: string[];
  isDemo: boolean;
};

/**
 * Data Access Layer. The single place the app reads the session and roles.
 * Roles come from the database (user_roles), never from a client value.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, { data: roleRows }, { data: hospitalRows }, { data: crewRows }] =
    await Promise.all([
      supabase.from("profiles").select("full_name, email, is_demo").eq("id", user.id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", user.id),
      supabase.from("hospital_users").select("hospital_id").eq("user_id", user.id),
      supabase.from("ambulance_crews").select("ambulance_id").eq("user_id", user.id).eq("is_active", true),
    ]);

  const roles = (roleRows ?? []).map((r) => r.role as AppRole);
  const order: AppRole[] = [
    "super_admin", "dispatcher", "hospital_admin", "hospital_emergency_team", "ambulance_crew", "family",
  ];
  const primaryRole = order.find((r) => roles.includes(r)) ?? null;

  return {
    id: user.id,
    email: profile?.email ?? user.email ?? null,
    fullName: profile?.full_name ?? (user.user_metadata?.full_name as string | undefined) ?? null,
    roles,
    primaryRole,
    hospitalIds: (hospitalRows ?? []).map((h) => h.hospital_id),
    ambulanceIds: (crewRows ?? []).map((c) => c.ambulance_id),
    isDemo: Boolean(profile?.is_demo),
  };
}

/** Where a role lands after sign-in. */
export function homeForRole(role: AppRole | null): string {
  switch (role) {
    case "super_admin": return "/administration";
    case "dispatcher": return "/dashboard";
    case "ambulance_crew": return "/crew";
    case "hospital_admin": return "/hospitals";
    case "hospital_emergency_team": return "/pre-alerts";
    case "family": return "/track";
    default: return "/dashboard";
  }
}

export function canDispatch(roles: AppRole[]) {
  return roles.includes("super_admin") || roles.includes("dispatcher");
}

export function canManageHospital(roles: AppRole[]) {
  return roles.includes("super_admin") || roles.includes("hospital_admin") || roles.includes("hospital_emergency_team");
}

export function isStaff(roles: AppRole[]) {
  return roles.some((r) => r !== "family");
}
