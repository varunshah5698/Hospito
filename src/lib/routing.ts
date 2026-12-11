import "server-only";

/**
 * Routing provider abstraction.
 *
 * OSRM (public demo server) gives real road-network routes. It is NOT
 * traffic-aware and it knows nothing about flooding — the UI says so.
 * A traffic provider can be plugged in later behind the same interface.
 */

export type RouteAlternative = {
  distanceM: number;
  durationS: number;
  geometry: [number, number][]; // [lon, lat]
  summary: string;
  weight: number;
};

export type RouteResult = {
  provider: string;
  profile: string;
  trafficAware: boolean;
  alternatives: RouteAlternative[];
  fetchedAt: string;
  degraded: boolean;
  error?: string;
};

const OSRM_BASE = process.env.OSRM_BASE_URL ?? "https://router.project-osrm.org";

export async function route(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
  opts: { alternatives?: number; timeoutMs?: number } = {},
): Promise<RouteResult> {
  const alternatives = opts.alternatives ?? 3;
  const timeoutMs = opts.timeoutMs ?? 6000;
  const url =
    `${OSRM_BASE}/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}` +
    `?overview=full&geometries=geojson&alternatives=${alternatives}&steps=false`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "GoldenHour-Mumbai/1.0 (emergency-response prototype)" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const json = (await res.json()) as {
      code: string;
      routes?: Array<{
        distance: number;
        duration: number;
        weight: number;
        weight_name: string;
        geometry: { coordinates: [number, number][] };
      }>;
    };
    if (json.code !== "Ok" || !json.routes?.length) {
      throw new Error(`OSRM code ${json.code}`);
    }
    return {
      provider: "osrm_public",
      profile: "driving",
      trafficAware: false,
      degraded: false,
      fetchedAt: new Date().toISOString(),
      alternatives: json.routes.map((r) => ({
        distanceM: Math.round(r.distance),
        durationS: Math.round(r.duration),
        geometry: r.geometry.coordinates,
        summary: r.weight_name ?? "fastest",
        weight: r.weight,
      })),
    };
  } catch (err) {
    return {
      provider: "osrm_public",
      profile: "driving",
      trafficAware: false,
      degraded: true,
      fetchedAt: new Date().toISOString(),
      alternatives: [],
      error: err instanceof Error ? err.message : "routing unavailable",
    };
  } finally {
    clearTimeout(timer);
  }
}

export { haversineKm, estimateMinutes } from "@/lib/geo";
