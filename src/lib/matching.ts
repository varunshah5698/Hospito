import "server-only";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { route, haversineKm, estimateMinutes, type RouteAlternative } from "@/lib/routing";

/**
 * Hospital matching.
 *
 * Hard eligibility is decided by the database (`hospital_readiness`), which
 * compares each hospital against the case's confirmed requirements and never
 * treats UNKNOWN as available. This module adds the routing layer and the
 * transparent ranking, and records why each candidate landed where it did.
 */

export type ReadinessItem = {
  key: string;
  level: "essential" | "desirable";
  min: number;
  kind: string;
  verdict: "met" | "not_met" | "unknown" | "stale";
  reason: string | null;
  provenance: string;
  verified: boolean;
  reported_at: string | null;
  available: number | null;
  total: number | null;
};

export type Readiness = {
  hospital_id: string;
  level: "ready" | "limited" | "unavailable" | "unknown" | "stale";
  confidence: string;
  receiving_status: string;
  receiving_fresh: boolean;
  last_reported_at: string | null;
  freshness_threshold_minutes: number;
  essential_failures: number;
  essential_unknown: number;
  desirable_failures: number;
  items: ReadinessItem[];
};

export type Candidate = {
  hospital_id: string;
  name: string;
  short_name: string | null;
  ward_code: string | null;
  locality: string | null;
  hospital_type: string;
  lat: number;
  lon: number;
  straight_line_m: number;
  receiving_status: string;
  data_feed_type: string;
  verification_status: string;
  readiness: Readiness;
  eligible: boolean;
  eligibility: "eligible" | "ineligible" | "requires_confirmation";
  // enriched by this module
  eta_minutes: number | null;
  distance_km: number | null;
  route_available: boolean;
  route_geometry?: [number, number][];
  rank: number | null;
  score: number | null;
  rank_reason: string;
};

export type MatchResult = {
  caseId: string;
  category: string;
  requirements: Array<{ key: string; level: string; min: number }>;
  radiusM: number;
  candidates: Candidate[];
  recommended: Candidate | null;
  routing: { provider: string; trafficAware: boolean; degraded: boolean; error?: string };
  computedAt: string;
};

/**
 * Ranking model — deliberately simple and explainable.
 *
 * 1. Hard filter: anything not eligible is excluded from ranking (but still
 *    returned, so the dispatcher can see why the nearest hospital lost).
 * 2. Among eligible candidates, score = ETA (dominant) + data-quality penalty.
 *    A hospital whose essential data is stale/partial is pushed down, because
 *    acting on uncertain data is a risk, not a tie-breaker.
 * 3. Nothing here uses a learned model. Every point of the score is traceable.
 */
function scoreCandidate(c: Candidate): { score: number; reason: string } {
  const eta = c.eta_minutes ?? null;
  if (eta === null) {
    return { score: Number.POSITIVE_INFINITY, reason: "No route estimate available" };
  }
  // Minutes are the primary cost.
  let score = eta;
  const notes: string[] = [`ETA ${eta} min`];

  // Data-quality penalty: prefer confirmed, fresh, verified information.
  if (c.readiness.confidence === "simulated") {
    score += 3;
    notes.push("+3 simulated capacity data");
  }
  if (c.readiness.level === "limited") {
    score += 2;
    notes.push("+2 limited on a desirable capability");
  }
  if (c.readiness.essential_unknown > 0) {
    score += 8;
    notes.push(`+8 ${c.readiness.essential_unknown} essential item(s) unconfirmed`);
  }
  if (!c.route_available) {
    score += 15;
    notes.push("+15 route estimate unavailable");
  }
  if (c.verification_status !== "verified") {
    score += 1;
    notes.push("+1 hospital record unverified");
  }

  return { score, reason: notes.join(" · ") };
}

export async function matchHospitals(
  caseId: string,
  opts: { radiusM?: number; limit?: number; withGeometry?: boolean } = {},
): Promise<MatchResult> {
  // Request-time work: routing and the clock must not be evaluated at prerender.
  await connection();
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("match_hospitals", {
    p_case: caseId,
    p_radius_m: opts.radiusM ?? 12000,
    p_limit: opts.limit ?? 12,
  });
  if (error) throw new Error(error.message);

  const raw = data as unknown as {
    case_id: string;
    category: string;
    requirements: Array<{ key: string; level: string; min: number }>;
    radius_m: number;
    candidates: Candidate[];
  };

  const { data: caseRow } = await supabase
    .from("emergency_cases")
    .select("incident_location")
    .eq("id", caseId)
    .single();

  // incident_location comes back as WKB hex; fetch coordinates via a tiny RPC-free query.
  const { data: coords } = await supabase
    .rpc("case_coordinates", { p_case: caseId })
    .maybeSingle<{ lat: number; lon: number }>();

  const origin = coords ?? { lat: 19.076, lon: 72.8777 };

  let routingDegraded = false;
  let routingError: string | undefined;
  let provider = "osrm_public";

  const enriched: Candidate[] = [];
  for (const c of raw.candidates) {
    const r = await route(origin, { lat: c.lat, lon: c.lon }, { alternatives: 1, timeoutMs: 5000 });
    provider = r.provider;
    if (r.degraded) {
      routingDegraded = true;
      routingError = r.error;
    }
    const best: RouteAlternative | undefined = r.alternatives[0];
    const km = best ? best.distanceM / 1000 : haversineKm(origin, { lat: c.lat, lon: c.lon });
    const eta = best ? Math.max(1, Math.round(best.durationS / 60)) : estimateMinutes(km);

    enriched.push({
      ...c,
      eta_minutes: eta,
      distance_km: Math.round(km * 10) / 10,
      route_available: Boolean(best),
      route_geometry: opts.withGeometry && best ? best.geometry : undefined,
      rank: null,
      score: null,
      rank_reason: "",
    });
  }

  // Rank eligible candidates only.
  const scored = enriched
    .filter((c) => c.eligible)
    .map((c) => {
      const { score, reason } = scoreCandidate(c);
      return { c, score, reason };
    })
    .sort((a, b) => a.score - b.score);

  scored.forEach((s, i) => {
    s.c.rank = i + 1;
    s.c.score = Math.round(s.score * 10) / 10;
    s.c.rank_reason = s.reason;
  });

  for (const c of enriched) {
    if (!c.eligible) {
      c.rank_reason =
        c.eligibility === "ineligible"
          ? "Excluded: an essential requirement is not met"
          : "Excluded: essential capacity could not be confirmed";
    }
  }

  // Stable presentation order: eligible by rank, then the rest by distance.
  enriched.sort((a, b) => {
    if (a.rank && b.rank) return a.rank - b.rank;
    if (a.rank) return -1;
    if (b.rank) return 1;
    return a.straight_line_m - b.straight_line_m;
  });

  return {
    caseId,
    category: raw.category,
    requirements: raw.requirements,
    radiusM: raw.radius_m,
    candidates: enriched,
    recommended: scored[0]?.c ?? null,
    routing: { provider, trafficAware: false, degraded: routingDegraded, error: routingError },
    computedAt: new Date().toISOString(),
  };
}
