import { query } from "./_generated/server";
import { v } from "convex/values";
import { canViewCase, requireUser } from "./lib/authz";
import { hospitalReadiness } from "./lib/readiness";
import { haversineM } from "./lib/geo";

export const candidates = query({
  args: {
    caseId: v.id("emergencyCases"),
    radiusM: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { caseId, radiusM = 12000, limit = 12 }) => {
    const user = await requireUser(ctx);
    if (!(await canViewCase(ctx, user, caseId))) {
      throw new Error("Not authorized for this case");
    }
    const c = await ctx.db.get(caseId);
    if (!c) throw new Error("Case not found");

    const [requirements, hospitals] = await Promise.all([
      ctx.db
        .query("emergencyRequirements")
        .withIndex("by_case", (q) => q.eq("caseId", caseId))
        .collect(),
      ctx.db.query("hospitals").collect(),
    ]);

    const reqs = requirements.map((r) => ({
      key: r.capabilityKey,
      level: r.requirementLevel,
      min: r.minQuantity,
    }));

    const near = hospitals
      .filter((h) => h.isActive)
      .map((h) => ({
        h,
        distanceM: haversineM(
          { lat: c.lat, lon: c.lon },
          { lat: h.lat, lon: h.lon },
        ),
      }))
      .filter((x) => x.distanceM <= radiusM)
      .sort((a, b) => a.distanceM - b.distanceM)
      .slice(0, limit);

    const rows = [];
    for (const { h, distanceM } of near) {
      const readiness = await hospitalReadiness(ctx, h._id, reqs);
      const eligible =
        readiness.level === "ready" || readiness.level === "limited";
      rows.push({
        hospital_id: h._id,
        name: h.name,
        short_name: h.shortName ?? null,
        ward_code: h.wardCode ?? null,
        locality: h.locality ?? null,
        hospital_type: h.hospitalType,
        lat: h.lat,
        lon: h.lon,
        straight_line_m: Math.round(distanceM),
        receiving_status: h.receivingStatus,
        data_feed_type: h.dataFeedType,
        verification_status: h.verificationStatus,
        readiness,
        eligible,
        eligibility: eligible
          ? "eligible"
          : readiness.level === "unavailable"
            ? "ineligible"
            : "requires_confirmation",
      });
    }

    return {
      case_id: caseId,
      category: c.category,
      origin: { lat: c.lat, lon: c.lon },
      requirements: reqs,
      radius_m: radiusM,
      candidates: rows,
    };
  },
});
