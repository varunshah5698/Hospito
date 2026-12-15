import { query } from "./_generated/server";
import { requireStaff } from "./lib/authz";

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const [hazards, corridors] = await Promise.all([
      ctx.db.query("roadHazards").withIndex("by_reported").order("desc").take(120),
      ctx.db.query("roadCorridors").collect(),
    ]);
    return {
      hazards: hazards.map((h) => ({
        id: h._id,
        type: h.hazardType,
        severity: h.severity,
        title: h.title,
        description: h.description ?? null,
        lat: h.lat,
        lon: h.lon,
        radius: h.affectedRadiusM,
        status: h.status,
        source: h.source,
        reportedBy: h.reportedByLabel ?? null,
        reportedAt: new Date(h.reportedAt).toISOString(),
        corridor: h.corridorKey ?? null,
        ward: h.wardCode ?? null,
      })),
      corridors: corridors.map((c) => ({
        key: c.key,
        name: c.name,
        lengthKm: c.lengthKm ?? null,
        geometry: (c.geometry as [number, number][][] | null)?.[0] ?? null,
      })),
    };
  },
});
