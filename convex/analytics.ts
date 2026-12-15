import { query } from "./_generated/server";
import { v } from "convex/values";
import { requireStaff } from "./lib/authz";
import { hospitalReadiness } from "./lib/readiness";

const ACTIVE = [
  "NEW",
  "TRIAGED",
  "MATCHING",
  "HOSPITAL_SELECTED",
  "AMBULANCE_ASSIGNED",
  "EN_ROUTE_TO_SCENE",
  "PATIENT_ONBOARD",
  "EN_ROUTE_TO_HOSPITAL",
  "ARRIVED",
  "BLOCKED",
  "REROUTING",
  "REQUIRES_REVIEW",
];

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function istHour(ms: number): string {
  const d = new Date(ms + 5.5 * 3600 * 1000);
  return String(d.getUTCHours()).padStart(2, "0");
}

export const overview = query({
  args: {
    filters: v.object({
      from: v.string(),
      to: v.string(),
      category: v.string(),
      ward: v.string(),
      hospitalId: v.string(),
      status: v.string(),
    }),
  },
  handler: async (ctx, { filters }) => {
    await requireStaff(ctx);

    const from = Date.parse(filters.from);
    const to = Date.parse(filters.to);

    const [cases, preAlerts, rejections, routeChanges, hazards, hospitals, fleet, orgs] =
      await Promise.all([
        ctx.db.query("emergencyCases").withIndex("by_created").collect(),
        ctx.db.query("preAlerts").collect(),
        ctx.db.query("emergencyAssignments").collect(),
        ctx.db.query("routeChangeEvents").collect(),
        ctx.db.query("roadHazards").collect(),
        ctx.db.query("hospitals").collect(),
        ctx.db.query("ambulances").collect(),
        ctx.db.query("organizations").collect(),
      ]);

    const rows = cases.filter((c) => {
      if (c.createdAt < from || c.createdAt > to) return false;
      if (filters.category !== "all" && c.category !== filters.category) return false;
      if (filters.ward !== "all" && c.wardCode !== filters.ward) return false;
      if (
        filters.hospitalId !== "all" &&
        c.destinationHospitalId !== filters.hospitalId
      ) {
        return false;
      }
      if (filters.status !== "all") {
        if (filters.status === "active") {
          if (!ACTIVE.includes(c.status)) return false;
        } else if (filters.status === "completed") {
          if (!["HANDOFF_COMPLETED", "CLOSED"].includes(c.status)) return false;
        } else if (c.status !== filters.status) return false;
      }
      return true;
    });

    const relevantPreAlerts = preAlerts.filter(
      (p) => p.createdAt >= from && p.createdAt <= to,
    );
    const relevantRejections = rejections.filter(
      (a) => a.rejectedAt !== undefined && a.rejectedAt >= from,
    );
    const relevantRouteChanges = routeChanges.filter(
      (r) => r.createdAt >= from && r.createdAt <= to,
    );

    const dispatchTimes: number[] = [];
    const sceneToHospital: number[] = [];
    const handoffTimes: number[] = [];
    for (const c of rows) {
      if (c.ambulanceAssignedAt !== undefined) {
        const m = (c.ambulanceAssignedAt - c.createdAt) / 60_000;
        if (m >= 0 && m < 240) dispatchTimes.push(m);
      }
      if (c.patientOnboardAt !== undefined && c.arrivedHospitalAt !== undefined) {
        const m = (c.arrivedHospitalAt - c.patientOnboardAt) / 60_000;
        if (m >= 0 && m < 300) sceneToHospital.push(m);
      }
      if (c.arrivedHospitalAt !== undefined && c.handoffCompletedAt !== undefined) {
        const m = (c.handoffCompletedAt - c.arrivedHospitalAt) / 60_000;
        if (m >= 0 && m < 300) handoffTimes.push(m);
      }
    }

    const ackTimes: number[] = [];
    for (const p of relevantPreAlerts) {
      if (p.acknowledgedAt !== undefined) {
        const m = (p.acknowledgedAt - p.createdAt) / 60_000;
        if (m >= 0 && m < 600) ackTimes.push(m);
      }
    }

    const dayMap = new Map<string, number>();
    const hourMap = new Map<string, number>();
    for (let i = 0; i < 24; i++) hourMap.set(String(i).padStart(2, "0"), 0);
    for (const c of rows) {
      const day = new Date(c.createdAt + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
      dayMap.set(day, (dayMap.get(day) ?? 0) + 1);
      const h = istHour(c.createdAt);
      hourMap.set(h, (hourMap.get(h) ?? 0) + 1);
    }

    const catMap = new Map<string, number>();
    const wardMap = new Map<string, number>();
    const statusMap = new Map<string, number>();
    for (const c of rows) {
      catMap.set(c.category, (catMap.get(c.category) ?? 0) + 1);
      if (c.wardCode) wardMap.set(c.wardCode, (wardMap.get(c.wardCode) ?? 0) + 1);
      statusMap.set(c.status, (statusMap.get(c.status) ?? 0) + 1);
    }

    const readinessMap = new Map<string, number>();
    for (const h of hospitals.filter((x) => x.isActive)) {
      const r = await hospitalReadiness(ctx, h._id, []);
      readinessMap.set(r.level, (readinessMap.get(r.level) ?? 0) + 1);
    }

    const rejMap = new Map<string, number>();
    for (const r of relevantRejections) {
      const key = (r.rejectionReason ?? "Unspecified").slice(0, 80);
      rejMap.set(key, (rejMap.get(key) ?? 0) + 1);
    }

    const orgName = new Map(orgs.map((o) => [o._id, o.name]));
    const opMap = new Map<string, { total: number; available: number }>();
    for (const v of fleet.filter((x) => x.isActive)) {
      const op = v.operatorId ? orgName.get(v.operatorId) ?? "Unassigned" : "Unassigned";
      const cur = opMap.get(op) ?? { total: 0, available: 0 };
      cur.total++;
      if (v.status === "available") cur.available++;
      opMap.set(op, cur);
    }

    const coverage = new Map<string, { hospitals: number; cases: number }>();
    for (const h of hospitals.filter((x) => x.isActive)) {
      if (!h.wardCode) continue;
      const cur = coverage.get(h.wardCode) ?? { hospitals: 0, cases: 0 };
      cur.hospitals++;
      coverage.set(h.wardCode, cur);
    }
    for (const [w, n] of wardMap) {
      const cur = coverage.get(w) ?? { hospitals: 0, cases: 0 };
      cur.cases = n;
      coverage.set(w, cur);
    }

    const provenanceCounts = { simulated: 0, manual: 0, real: 0, unknown: 0 };
    for (const c of rows) {
      const p = c.provenance as keyof typeof provenanceCounts;
      if (p in provenanceCounts) provenanceCounts[p]++;
    }

    return {
      filters,
      totals: {
        cases: rows.length,
        completed: rows.filter((c) => ["HANDOFF_COMPLETED", "CLOSED"].includes(c.status)).length,
        cancelled: rows.filter((c) => c.status === "CANCELLED").length,
        active: rows.filter(
          (c) => !["HANDOFF_COMPLETED", "CLOSED", "CANCELLED"].includes(c.status),
        ).length,
        medianDispatchMin: median(dispatchTimes),
        medianSceneToHospitalMin: median(sceneToHospital),
        medianHandoffMin: median(handoffTimes),
        acknowledgementMin: median(ackTimes),
        rejectionCount: relevantRejections.length,
        routeChangeCount: relevantRouteChanges.length,
        hazardDelayCount: hazards.filter(
          (h) => h.status === "active" && ["high", "impassable"].includes(h.severity),
        ).length,
      },
      byDay: Array.from(dayMap, ([day, count]) => ({ day, count })).sort((a, b) =>
        a.day.localeCompare(b.day),
      ),
      byHour: Array.from(hourMap, ([hour, count]) => ({ hour, count })).sort((a, b) =>
        a.hour.localeCompare(b.hour),
      ),
      byCategory: Array.from(catMap, ([category, count]) => ({ category, count })).sort(
        (a, b) => b.count - a.count,
      ),
      byWard: Array.from(wardMap, ([ward, count]) => ({ ward, count })).sort(
        (a, b) => b.count - a.count,
      ),
      byStatus: Array.from(statusMap, ([status, count]) => ({ status, count })).sort(
        (a, b) => b.count - a.count,
      ),
      readiness: Array.from(readinessMap, ([level, count]) => ({ level, count })),
      rejections: Array.from(rejMap, ([reason, count]) => ({ reason, count })).sort(
        (a, b) => b.count - a.count,
      ),
      fleet: Array.from(opMap, ([operator, v]) => ({ operator, ...v })),
      dataQuality: provenanceCounts,
      wardCoverage: Array.from(coverage, ([ward, v]) => ({ ward, ...v })).sort(
        (a, b) => b.cases - a.cases,
      ),
      definitions: [
        { metric: "Dispatch-to-assignment", definition: "Minutes from case creation to an ambulance assignment being created. Not the same as call-to-arrival." },
        { metric: "Scene-to-hospital", definition: "Minutes from patient onboard to arrival at the receiving hospital." },
        { metric: "Handoff time", definition: "Minutes from hospital arrival to handoff being recorded by the receiving team." },
        { metric: "Acknowledgement time", definition: "Minutes from pre-alert sent to the receiving hospital acknowledging it." },
        { metric: "Readiness", definition: "Current level per hospital against the general template. Per-case readiness is computed at match time." },
      ],
    };
  },
});
