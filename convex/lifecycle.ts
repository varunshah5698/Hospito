import {
  action,
  internalMutation,
  internalQuery,
  mutation,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  actorLabel,
  canViewCase,
  currentUser,
  isDispatch,
  isHospitalUserOf,
  isStaff,
  requireDispatch,
  requireStaff,
  requireUser,
  type AppRole,
  type SessionUser,
} from "./lib/authz";
import { haversineM, pointInMultiPolygon } from "./lib/geo";
import { logAudit } from "./lib/audit";

const iso = (ms: number | undefined | null) =>
  ms === undefined || ms === null ? null : new Date(ms).toISOString();

const TRANSITIONS: Record<string, AppRole[]> = {
  "NEW>TRIAGED": ["super_admin", "dispatcher", "ambulance_crew"],
  "NEW>HOSPITAL_SELECTED": ["super_admin", "dispatcher"],
  "NEW>AMBULANCE_ASSIGNED": ["super_admin", "dispatcher"],
  "NEW>CANCELLED": ["super_admin", "dispatcher"],
  "NEW>REQUIRES_REVIEW": ["super_admin", "dispatcher"],
  "TRIAGED>MATCHING": ["super_admin", "dispatcher"],
  "TRIAGED>HOSPITAL_SELECTED": ["super_admin", "dispatcher"],
  "TRIAGED>AMBULANCE_ASSIGNED": ["super_admin", "dispatcher"],
  "TRIAGED>CANCELLED": ["super_admin", "dispatcher"],
  "TRIAGED>REQUIRES_REVIEW": ["super_admin", "dispatcher"],
  "MATCHING>HOSPITAL_SELECTED": ["super_admin", "dispatcher"],
  "MATCHING>AMBULANCE_ASSIGNED": ["super_admin", "dispatcher"],
  "MATCHING>CANCELLED": ["super_admin", "dispatcher"],
  "MATCHING>REQUIRES_REVIEW": ["super_admin", "dispatcher"],
  "HOSPITAL_SELECTED>AMBULANCE_ASSIGNED": ["super_admin", "dispatcher"],
  "HOSPITAL_SELECTED>REROUTING": ["super_admin", "dispatcher", "hospital_admin", "hospital_emergency_team"],
  "HOSPITAL_SELECTED>CANCELLED": ["super_admin", "dispatcher"],
  "HOSPITAL_SELECTED>REQUIRES_REVIEW": ["super_admin", "dispatcher"],
  "AMBULANCE_ASSIGNED>EN_ROUTE_TO_SCENE": ["super_admin", "dispatcher", "ambulance_crew"],
  "AMBULANCE_ASSIGNED>REROUTING": ["super_admin", "dispatcher", "hospital_admin", "hospital_emergency_team"],
  "AMBULANCE_ASSIGNED>CANCELLED": ["super_admin", "dispatcher"],
  "AMBULANCE_ASSIGNED>REQUIRES_REVIEW": ["super_admin", "dispatcher", "ambulance_crew"],
  "EN_ROUTE_TO_SCENE>PATIENT_ONBOARD": ["super_admin", "dispatcher", "ambulance_crew"],
  "EN_ROUTE_TO_SCENE>BLOCKED": ["super_admin", "dispatcher", "ambulance_crew"],
  "EN_ROUTE_TO_SCENE>REROUTING": ["super_admin", "dispatcher", "hospital_admin", "hospital_emergency_team"],
  "EN_ROUTE_TO_SCENE>CANCELLED": ["super_admin", "dispatcher"],
  "EN_ROUTE_TO_SCENE>REQUIRES_REVIEW": ["super_admin", "dispatcher", "ambulance_crew"],
  "PATIENT_ONBOARD>EN_ROUTE_TO_HOSPITAL": ["super_admin", "dispatcher", "ambulance_crew"],
  "PATIENT_ONBOARD>BLOCKED": ["super_admin", "dispatcher", "ambulance_crew"],
  "PATIENT_ONBOARD>REROUTING": ["super_admin", "dispatcher", "hospital_admin", "hospital_emergency_team"],
  "PATIENT_ONBOARD>CANCELLED": ["super_admin", "dispatcher"],
  "PATIENT_ONBOARD>REQUIRES_REVIEW": ["super_admin", "dispatcher", "ambulance_crew"],
  "EN_ROUTE_TO_HOSPITAL>ARRIVED": ["super_admin", "dispatcher", "ambulance_crew"],
  "EN_ROUTE_TO_HOSPITAL>BLOCKED": ["super_admin", "dispatcher", "ambulance_crew"],
  "EN_ROUTE_TO_HOSPITAL>REROUTING": ["super_admin", "dispatcher", "hospital_admin", "hospital_emergency_team"],
  "EN_ROUTE_TO_HOSPITAL>REQUIRES_REVIEW": ["super_admin", "dispatcher", "ambulance_crew"],
  "ARRIVED>HANDOFF_COMPLETED": ["super_admin", "dispatcher", "ambulance_crew", "hospital_admin", "hospital_emergency_team"],
  "ARRIVED>REQUIRES_REVIEW": ["super_admin", "dispatcher", "hospital_admin", "hospital_emergency_team"],
  "HANDOFF_COMPLETED>CLOSED": ["super_admin", "dispatcher", "hospital_admin", "hospital_emergency_team"],
  "BLOCKED>REROUTING": ["super_admin", "dispatcher", "ambulance_crew"],
  "BLOCKED>EN_ROUTE_TO_SCENE": ["super_admin", "dispatcher", "ambulance_crew"],
  "BLOCKED>PATIENT_ONBOARD": ["super_admin", "dispatcher", "ambulance_crew"],
  "BLOCKED>EN_ROUTE_TO_HOSPITAL": ["super_admin", "dispatcher", "ambulance_crew"],
  "BLOCKED>CANCELLED": ["super_admin", "dispatcher"],
  "BLOCKED>REQUIRES_REVIEW": ["super_admin", "dispatcher"],
  "REROUTING>HOSPITAL_SELECTED": ["super_admin", "dispatcher"],
  "REROUTING>AMBULANCE_ASSIGNED": ["super_admin", "dispatcher"],
  "REROUTING>EN_ROUTE_TO_SCENE": ["super_admin", "dispatcher", "ambulance_crew"],
  "REROUTING>PATIENT_ONBOARD": ["super_admin", "dispatcher", "ambulance_crew"],
  "REROUTING>EN_ROUTE_TO_HOSPITAL": ["super_admin", "dispatcher", "ambulance_crew"],
  "REROUTING>CANCELLED": ["super_admin", "dispatcher"],
  "REROUTING>REQUIRES_REVIEW": ["super_admin", "dispatcher"],
  "REQUIRES_REVIEW>TRIAGED": ["super_admin", "dispatcher"],
  "REQUIRES_REVIEW>MATCHING": ["super_admin", "dispatcher"],
  "REQUIRES_REVIEW>HOSPITAL_SELECTED": ["super_admin", "dispatcher"],
  "REQUIRES_REVIEW>AMBULANCE_ASSIGNED": ["super_admin", "dispatcher"],
  "REQUIRES_REVIEW>EN_ROUTE_TO_SCENE": ["super_admin", "dispatcher"],
  "REQUIRES_REVIEW>PATIENT_ONBOARD": ["super_admin", "dispatcher"],
  "REQUIRES_REVIEW>EN_ROUTE_TO_HOSPITAL": ["super_admin", "dispatcher"],
  "REQUIRES_REVIEW>ARRIVED": ["super_admin", "dispatcher"],
  "REQUIRES_REVIEW>CANCELLED": ["super_admin", "dispatcher"],
};

type CaseStatus = Doc<"emergencyCases">["status"];

async function insertEvent(
  ctx: Parameters<typeof logAudit>[0],
  caseId: Id<"emergencyCases">,
  eventType: string,
  user: SessionUser | null,
  fromStatus?: CaseStatus,
  toStatus?: CaseStatus,
  payload?: unknown,
) {
  await ctx.db.insert("emergencyCaseEvents", {
    caseId,
    eventType,
    fromStatus,
    toStatus,
    actorId: user?.userId,
    actorLabel: await actorLabel(ctx, user),
    payload: payload ?? {},
    createdAt: Date.now(),
  });
}

async function applyTransition(
  ctx: Parameters<typeof logAudit>[0],
  user: SessionUser,
  caseId: Id<"emergencyCases">,
  to: CaseStatus,
  note?: string,
  payload?: unknown,
) {
  if (!isStaff(user)) throw new ConvexError("Not authorized");
  const c = await ctx.db.get(caseId);
  if (!c) throw new ConvexError("Case not found");
  if (!(await canViewCase(ctx, user, caseId))) {
    throw new ConvexError("Not authorized for this case");
  }
  if (c.status === to) return { ok: true, status: to, unchanged: true };

  const allowed = TRANSITIONS[`${c.status}>${to}`];
  if (!allowed) {
    throw new ConvexError(`Illegal transition ${c.status} -> ${to}`);
  }
  if (!allowed.some((r) => user.roles.includes(r))) {
    throw new ConvexError(
      `Your role cannot move this case from ${c.status} to ${to}`,
    );
  }

  const now = Date.now();
  const patch: Partial<Doc<"emergencyCases">> = {
    previousStatus: c.status,
    status: to,
    updatedAt: now,
  };
  if (to === "REQUIRES_REVIEW") patch.reviewReason = note ?? c.reviewReason;
  if (to === "CANCELLED") patch.cancelReason = note ?? c.cancelReason;

  const milestone: Partial<Record<CaseStatus, keyof Doc<"emergencyCases">>> = {
    TRIAGED: "triagedAt",
    MATCHING: "matchingStartedAt",
    HOSPITAL_SELECTED: "hospitalSelectedAt",
    AMBULANCE_ASSIGNED: "ambulanceAssignedAt",
    EN_ROUTE_TO_SCENE: "enRouteSceneAt",
    PATIENT_ONBOARD: "patientOnboardAt",
    EN_ROUTE_TO_HOSPITAL: "enRouteHospitalAt",
    ARRIVED: "arrivedHospitalAt",
    HANDOFF_COMPLETED: "handoffCompletedAt",
    CLOSED: "closedAt",
    CANCELLED: "cancelledAt",
  };
  const key = milestone[to];
  if (key) (patch as Record<string, unknown>)[key] = c[key] ?? now;
  if (to === "PATIENT_ONBOARD") {
    (patch as Record<string, unknown>).atSceneAt = c.atSceneAt ?? now;
  }

  await ctx.db.patch(caseId, patch);
  await insertEvent(ctx, caseId, "status_change", user, c.status, to, {
    ...(typeof payload === "object" && payload ? payload : {}),
    note: note ?? null,
  });

  if (to === "EN_ROUTE_TO_SCENE" && c.currentAmbulanceId) {
    await ctx.db.patch(c.currentAmbulanceId, {
      status: "en_route_to_scene",
      updatedAt: now,
    });
  } else if (to === "PATIENT_ONBOARD" && c.currentAmbulanceId) {
    await ctx.db.patch(c.currentAmbulanceId, { status: "at_scene", updatedAt: now });
  } else if (to === "EN_ROUTE_TO_HOSPITAL" && c.currentAmbulanceId) {
    await ctx.db.patch(c.currentAmbulanceId, {
      status: "transporting",
      updatedAt: now,
    });
  } else if (to === "ARRIVED") {
    if (c.currentAmbulanceId) {
      await ctx.db.patch(c.currentAmbulanceId, {
        status: "at_hospital",
        updatedAt: now,
      });
    }
    const incoming = await ctx.db
      .query("hospitalIncomingCases")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const i of incoming.filter((x) => x.status === "expected")) {
      await ctx.db.patch(i._id, { status: "arrived", updatedAt: now });
    }
    if (c.destinationHospitalId) {
      const existing = await ctx.db
        .query("clinicalHandoffs")
        .withIndex("by_case", (q) => q.eq("caseId", caseId))
        .unique();
      if (existing) {
        await ctx.db.patch(existing._id, {
          arrivedAt: existing.arrivedAt ?? now,
          handoffStatus: "in_progress",
          updatedAt: now,
        });
      } else {
        await ctx.db.insert("clinicalHandoffs", {
          caseId,
          hospitalId: c.destinationHospitalId,
          arrivedAt: now,
          receivingTeamConfirmed: false,
          handoffStatus: "in_progress",
          createdAt: now,
          updatedAt: now,
        });
      }
    }
  } else if (to === "HANDOFF_COMPLETED") {
    const handoff = await ctx.db
      .query("clinicalHandoffs")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .unique();
    if (handoff) {
      await ctx.db.patch(handoff._id, {
        handoffStatus: "completed",
        handoffAt: now,
        updatedAt: now,
      });
    }
    const incoming = await ctx.db
      .query("hospitalIncomingCases")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const i of incoming) {
      await ctx.db.patch(i._id, { status: "handed_over", updatedAt: now });
    }
  } else if (to === "CLOSED") {
    if (c.currentAmbulanceId) {
      await ctx.db.patch(c.currentAmbulanceId, {
        status: "available",
        currentCaseId: undefined,
        updatedAt: now,
      });
    }
    const ambAssignments = await ctx.db
      .query("ambulanceAssignments")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const a of ambAssignments.filter((x) =>
      ["pending_acceptance", "accepted"].includes(x.status),
    )) {
      await ctx.db.patch(a._id, { status: "completed", completedAt: now });
    }
    const hospAssignments = await ctx.db
      .query("emergencyAssignments")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const a of hospAssignments.filter((x) =>
      ["approved", "confirmed"].includes(x.status),
    )) {
      await ctx.db.patch(a._id, { status: "completed", updatedAt: now });
    }
  } else if (to === "CANCELLED") {
    if (c.currentAmbulanceId) {
      await ctx.db.patch(c.currentAmbulanceId, {
        status: "available",
        currentCaseId: undefined,
        updatedAt: now,
      });
    }
    const ambAssignments = await ctx.db
      .query("ambulanceAssignments")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const a of ambAssignments.filter((x) =>
      ["pending_acceptance", "accepted"].includes(x.status),
    )) {
      await ctx.db.patch(a._id, {
        status: "cancelled",
        cancelledAt: now,
        cancelReason: note ?? "Case cancelled",
      });
    }
    const alerts = await ctx.db
      .query("preAlerts")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const p of alerts.filter(
      (x) => !["REJECTED", "EXPIRED", "CANCELLED"].includes(x.status),
    )) {
      await ctx.db.patch(p._id, { status: "CANCELLED", updatedAt: now });
    }
    const incoming = await ctx.db
      .query("hospitalIncomingCases")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const i of incoming) {
      await ctx.db.patch(i._id, { status: "cancelled", updatedAt: now });
    }
  }

  await logAudit(
    ctx,
    user,
    "case.transition",
    "emergency_case",
    caseId,
    { from: c.status },
    { to, note: note ?? null },
    caseId,
  );

  return { ok: true, status: to, from: c.status };
}

async function nextCaseNumber(ctx: Parameters<typeof logAudit>[0]) {
  const counter = await ctx.db
    .query("counters")
    .withIndex("by_name", (q) => q.eq("name", "case_number"))
    .unique();
  const value = (counter?.value ?? 0) + 1;
  if (counter) await ctx.db.patch(counter._id, { value });
  else await ctx.db.insert("counters", { name: "case_number", value });

  const date = new Date(Date.now() + 5.5 * 3600 * 1000);
  const yy = String(date.getUTCFullYear()).slice(2);
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `GH-${yy}${mm}${dd}-${String(value).padStart(4, "0")}`;
}

export const createEmergency = mutation({
  args: { payload: v.any() },
  handler: async (ctx, { payload }) => {
    const user = await requireDispatch(ctx);
    const p = payload as Record<string, unknown>;
    const lat = Number(p.lat);
    const lon = Number(p.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      throw new ConvexError("Incident coordinates are required");
    }
    if (!p.category) throw new ConvexError("Emergency category is required");

    const [wards, localities, templates] = await Promise.all([
      ctx.db.query("wards").collect(),
      ctx.db.query("localities").collect(),
      ctx.db.query("requirementTemplates").collect(),
    ]);

    let wardCode: string | undefined;
    const ward = wards.find((w) => w.boundary && pointInMultiPolygon(lon, lat, w.boundary));
    if (ward) wardCode = ward.code;

    let locality: string | undefined;
    let nearest = Number.POSITIVE_INFINITY;
    for (const l of localities) {
      const d = haversineM({ lat, lon }, l);
      if (d < nearest) {
        nearest = d;
        locality = l.name;
      }
    }

    const now = Date.now();
    const optStr = (value: unknown) =>
      typeof value === "string" && value.length > 0 ? value : undefined;
    const caseNumber = await nextCaseNumber(ctx);
    const caseId = await ctx.db.insert("emergencyCases", {
      caseNumber,
      status: "NEW",
      category: p.category as Doc<"emergencyCases">["category"],
      acuity: (p.acuity as Doc<"emergencyCases">["acuity"]) ?? "unknown",
      lat,
      lon,
      incidentAddress: optStr(p.address),
      incidentLandmark: optStr(p.landmark),
      wardCode,
      locality: optStr(p.locality) ?? locality,
      locationSource: (p.location_source as string | undefined) ?? "map_pick",
      locationConfirmed: Boolean(p.location_confirmed),
      patientAgeYears: p.patient_age_years
        ? Number(p.patient_age_years)
        : undefined,
      patientAgeGroup: (p.patient_age_group as string | undefined) ?? "unknown",
      patientSex: (p.patient_sex as string | undefined) ?? "unknown",
      description: optStr(p.description),
      reportedSymptoms: Array.isArray(p.symptoms) ? (p.symptoms as string[]) : [],
      observations: optStr(p.observations),
      ambulanceRequirement: p.ambulance_requirement
        ? (p.ambulance_requirement as never)
        : undefined,
      requirementsConfirmed: false,
      isSimulated: false,
      provenance: (p.provenance as Doc<"emergencyCases">["provenance"]) ?? "manual",
      createdBy: user.userId,
      createdAt: now,
      updatedAt: now,
      triagedAt: now,
    });

    const reqs = Array.isArray(p.requirements)
      ? (p.requirements as Array<{ key: string; level?: string; min?: number }>)
      : [];
    if (reqs.length > 0) {
      for (const r of reqs) {
        await ctx.db.insert("emergencyRequirements", {
          caseId,
          capabilityKey: r.key,
          requirementLevel:
            (r.level as "essential" | "desirable") ?? "essential",
          minQuantity: r.min ?? 1,
          source: "clinician_modified",
          confirmed: true,
          confirmedBy: user.userId,
          confirmedAt: now,
          createdAt: now,
        });
      }
    } else {
      for (const t of templates.filter(
        (t) =>
          t.category === p.category && t.validationStatus !== "retired",
      )) {
        await ctx.db.insert("emergencyRequirements", {
          caseId,
          capabilityKey: t.capabilityKey,
          requirementLevel: t.requirementLevel,
          minQuantity: t.minQuantity,
          source: "template",
          confirmed: false,
          createdAt: now,
        });
      }
    }

    if (p.caller_name || p.patient_name) {
      await ctx.db.insert("emergencyPatientIdentity", {
        caseId,
        patientName: optStr(p.patient_name),
        callerName: optStr(p.caller_name),
        callerPhone: optStr(p.caller_phone),
        relationToPatient: optStr(p.relation_to_patient),
        notes: optStr(p.identity_notes),
        createdAt: now,
        updatedAt: now,
      });
    }

    await insertEvent(ctx, caseId, "case_created", user, undefined, "NEW", {
      category: p.category,
      ward: wardCode,
    });
    await logAudit(
      ctx,
      user,
      "case.create",
      "emergency_case",
      caseId,
      undefined,
      { case_number: caseNumber, category: p.category },
      caseId,
    );

    return { case_id: caseId, case_number: caseNumber, ward_code: wardCode };
  },
});

export const transitionCase = mutation({
  args: {
    caseId: v.id("emergencyCases"),
    to: v.string(),
    note: v.optional(v.string()),
    payload: v.optional(v.any()),
  },
  handler: async (ctx, { caseId, to, note, payload }) => {
    const user = await requireStaff(ctx);
    return applyTransition(
      ctx,
      user,
      caseId,
      to as CaseStatus,
      note ?? undefined,
      payload,
    );
  },
});

export const approveDestination = mutation({
  args: {
    caseId: v.id("emergencyCases"),
    hospitalId: v.id("hospitals"),
    snapshot: v.optional(v.any()),
    overrideReason: v.optional(v.string()),
  },
  handler: async (ctx, { caseId, hospitalId, snapshot, overrideReason }) => {
    const user = await requireDispatch(ctx);
    const c = await ctx.db.get(caseId);
    if (!c) throw new ConvexError("Case not found");
    const snap = (snapshot ?? {}) as Record<string, unknown>;
    const etaMinutes =
      snap.eta_minutes === undefined || snap.eta_minutes === null
        ? undefined
        : Number(snap.eta_minutes);
    const now = Date.now();

    const existing = await ctx.db
      .query("emergencyAssignments")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const a of existing.filter((x) =>
      ["approved", "confirmed"].includes(x.status),
    )) {
      await ctx.db.patch(a._id, { status: "superseded", updatedAt: now });
    }

    const assignmentId = await ctx.db.insert("emergencyAssignments", {
      caseId,
      hospitalId,
      status: "approved",
      rank: snap.rank === undefined ? undefined : Number(snap.rank),
      eligibility: snap.eligibility as string | undefined,
      etaMinutes,
      matchSnapshot: snap,
      readinessSnapshot: snap.readiness ?? {},
      overrideReason,
      approvedBy: user.userId,
      approvedAt: now,
      updatedAt: now,
    });

    await ctx.db.patch(caseId, {
      destinationHospitalId: hospitalId,
      destinationApprovedBy: user.userId,
      destinationApprovedAt: now,
      currentEtaAt:
        etaMinutes === undefined ? c.currentEtaAt : now + etaMinutes * 60_000,
      updatedAt: now,
    });

    const incoming = await ctx.db
      .query("hospitalIncomingCases")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    const match = incoming.find((i) => i.hospitalId === hospitalId);
    if (match) {
      await ctx.db.patch(match._id, {
        status: "expected",
        etaAt: etaMinutes === undefined ? undefined : now + etaMinutes * 60_000,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("hospitalIncomingCases", {
        hospitalId,
        caseId,
        status: "expected",
        etaAt: etaMinutes === undefined ? undefined : now + etaMinutes * 60_000,
        createdAt: now,
        updatedAt: now,
      });
    }

    await insertEvent(ctx, caseId, "destination_approved", user, undefined, undefined, {
      hospital_id: hospitalId,
      eta_minutes: etaMinutes ?? null,
      override_reason: overrideReason ?? null,
    });
    await logAudit(
      ctx,
      user,
      "case.approve_destination",
      "emergency_case",
      caseId,
      undefined,
      { hospital_id: hospitalId, eta_minutes: etaMinutes ?? null },
      caseId,
    );

    if (
      ["NEW", "TRIAGED", "MATCHING", "REQUIRES_REVIEW", "REROUTING"].includes(
        c.status,
      )
    ) {
      await applyTransition(ctx, user, caseId, "HOSPITAL_SELECTED", "Destination approved", {
        hospital_id: hospitalId,
      });
    }

    return { ok: true, assignment_id: assignmentId };
  },
});

export const confirmHospital = mutation({
  args: { caseId: v.id("emergencyCases") },
  handler: async (ctx, { caseId }) => {
    const user = await requireStaff(ctx);
    const c = await ctx.db.get(caseId);
    if (!c) throw new ConvexError("Case not found");
    const hospitalId = c.destinationHospitalId;
    if (!hospitalId) throw new ConvexError("No destination selected");
    if (!isHospitalUserOf(user, hospitalId) && !isDispatch(user)) {
      throw new ConvexError("Not authorized for this hospital");
    }
    const now = Date.now();

    const assignments = await ctx.db
      .query("emergencyAssignments")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const a of assignments.filter(
      (x) => x.hospitalId === hospitalId && x.status === "approved",
    )) {
      await ctx.db.patch(a._id, {
        status: "confirmed",
        confirmedAt: now,
        updatedAt: now,
      });
    }
    const incoming = await ctx.db
      .query("hospitalIncomingCases")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const i of incoming.filter((x) => x.hospitalId === hospitalId)) {
      await ctx.db.patch(i._id, { status: "expected", updatedAt: now });
    }

    await insertEvent(ctx, caseId, "hospital_confirmed", user, undefined, undefined, {
      hospital_id: hospitalId,
    });
    await logAudit(ctx, user, "case.confirm_hospital", "emergency_case", caseId, undefined, { hospital_id: hospitalId }, caseId);
    return { ok: true };
  },
});

export const rejectHospital = mutation({
  args: {
    caseId: v.id("emergencyCases"),
    reason: v.string(),
    missing: v.optional(v.array(v.string())),
  },
  handler: async (ctx, { caseId, reason, missing }) => {
    const user = await requireStaff(ctx);
    const c = await ctx.db.get(caseId);
    if (!c) throw new ConvexError("Case not found");
    const hospitalId = c.destinationHospitalId;
    if (!hospitalId) throw new ConvexError("No destination selected");
    if (!isHospitalUserOf(user, hospitalId) && !isDispatch(user)) {
      throw new ConvexError("Not authorized for this hospital");
    }
    if (!reason || reason.trim().length < 4) {
      throw new ConvexError("A rejection reason is required");
    }
    const now = Date.now();

    const assignments = await ctx.db
      .query("emergencyAssignments")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const a of assignments.filter(
      (x) =>
        x.hospitalId === hospitalId &&
        ["approved", "confirmed"].includes(x.status),
    )) {
      await ctx.db.patch(a._id, {
        status: "rejected",
        rejectedAt: now,
        rejectionReason: reason,
        updatedAt: now,
      });
    }

    const incoming = await ctx.db
      .query("hospitalIncomingCases")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const i of incoming.filter((x) => x.hospitalId === hospitalId)) {
      await ctx.db.patch(i._id, { status: "redirected", updatedAt: now });
    }

    const preAlerts = await ctx.db
      .query("preAlerts")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    const pre = preAlerts
      .filter(
        (p) =>
          p.hospitalId === hospitalId &&
          !["REJECTED", "EXPIRED", "CANCELLED"].includes(p.status),
      )
      .sort((a, b) => b.createdAt - a.createdAt)[0];

    if (pre) {
      await ctx.db.patch(pre._id, {
        status: "REJECTED",
        rejectedAt: now,
        rejectionReason: reason,
        updatedAt: now,
      });
      await ctx.db.insert("preAlertEvents", {
        preAlertId: pre._id,
        fromStatus: pre.status as Doc<"preAlerts">["status"],
        toStatus: "REJECTED",
        actorId: user.userId,
        actorLabel: await actorLabel(ctx, user),
        note: reason,
        payload: { missing: missing ?? [] },
        createdAt: now,
      });
      await ctx.db.insert("hospitalAcknowledgements", {
        preAlertId: pre._id,
        hospitalId,
        response: "rejected",
        note: reason,
        missingResources: missing ?? [],
        acknowledgedBy: user.userId,
        acknowledgedByLabel: await actorLabel(ctx, user),
        createdAt: now,
      });
    }

    await ctx.db.patch(caseId, {
      destinationHospitalId: undefined,
      currentEtaAt: undefined,
      updatedAt: now,
    });
    await insertEvent(ctx, caseId, "hospital_rejected", user, undefined, undefined, {
      hospital_id: hospitalId,
      reason,
      missing: missing ?? [],
    });
    await logAudit(ctx, user, "case.reject_hospital", "emergency_case", caseId, undefined, { hospital_id: hospitalId, reason }, caseId);

    await applyTransition(ctx, user, caseId, "REROUTING", `Hospital rejected: ${reason}`, {
      rejected_hospital_id: hospitalId,
      missing: missing ?? [],
    });

    return { ok: true, status: "REROUTING" };
  },
});

export const assignAmbulance = mutation({
  args: {
    caseId: v.id("emergencyCases"),
    ambulanceId: v.id("ambulances"),
    recommendation: v.optional(v.any()),
  },
  handler: async (ctx, { caseId, ambulanceId, recommendation }) => {
    const user = await requireDispatch(ctx);
    const c = await ctx.db.get(caseId);
    if (!c) throw new ConvexError("Case not found");
    const amb = await ctx.db.get(ambulanceId);
    if (!amb) throw new ConvexError("Ambulance not found");
    if (amb.status !== "available") {
      throw new ConvexError(
        `Ambulance ${amb.callSign} is not available (status: ${amb.status})`,
      );
    }
    const rec = (recommendation ?? {}) as Record<string, unknown>;
    const eta =
      rec.eta_to_scene_minutes === undefined || rec.eta_to_scene_minutes === null
        ? undefined
        : Number(rec.eta_to_scene_minutes);
    const now = Date.now();

    const existing = await ctx.db
      .query("ambulanceAssignments")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const a of existing.filter((x) =>
      ["pending_acceptance", "accepted"].includes(x.status),
    )) {
      await ctx.db.patch(a._id, {
        status: "cancelled",
        cancelledAt: now,
        cancelReason: "Reassigned",
      });
    }

    const assignmentId = await ctx.db.insert("ambulanceAssignments", {
      caseId,
      ambulanceId,
      status: "pending_acceptance",
      recommended: Boolean(rec.recommended),
      recommendation: rec,
      etaToSceneMinutes: eta,
      approvedBy: user.userId,
      createdAt: now,
    });

    await ctx.db.patch(ambulanceId, {
      status: "assigned",
      currentCaseId: caseId,
      updatedAt: now,
    });
    await ctx.db.patch(caseId, {
      currentAmbulanceId: ambulanceId,
      sceneEtaAt: eta === undefined ? undefined : now + eta * 60_000,
      updatedAt: now,
    });
    await insertEvent(ctx, caseId, "ambulance_assigned", user, undefined, undefined, {
      ambulance_id: ambulanceId,
      call_sign: amb.callSign,
      eta_to_scene_minutes: eta ?? null,
    });
    await logAudit(ctx, user, "case.assign_ambulance", "emergency_case", caseId, undefined, { ambulance_id: ambulanceId, eta }, caseId);

    if (
      ["NEW", "TRIAGED", "MATCHING", "HOSPITAL_SELECTED", "REQUIRES_REVIEW", "REROUTING"].includes(
        c.status,
      )
    ) {
      await applyTransition(ctx, user, caseId, "AMBULANCE_ASSIGNED", "Ambulance assigned", {
        ambulance_id: ambulanceId,
      });
    }

    return { ok: true, assignment_id: assignmentId };
  },
});

export const respondAssignment = mutation({
  args: {
    assignmentId: v.id("ambulanceAssignments"),
    accept: v.boolean(),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, { assignmentId, accept, reason }) => {
    const user = await requireUser(ctx);
    const a = await ctx.db.get(assignmentId);
    if (!a) throw new ConvexError("Assignment not found");
    if (
      !user.ambulanceIds.includes(a.ambulanceId) &&
      !isDispatch(user)
    ) {
      throw new ConvexError("Not authorized for this assignment");
    }
    const c = await ctx.db.get(a.caseId);
    if (!c) throw new ConvexError("Case not found");
    const now = Date.now();

    if (accept) {
      await ctx.db.patch(assignmentId, { status: "accepted", acceptedAt: now });
      await insertEvent(ctx, a.caseId, "assignment_accepted", user, undefined, undefined, {
        assignment_id: assignmentId,
      });
    } else {
      await ctx.db.patch(assignmentId, {
        status: "declined",
        declinedAt: now,
        declineReason: reason,
      });
      await ctx.db.patch(a.ambulanceId, {
        status: "available",
        currentCaseId: undefined,
        updatedAt: now,
      });
      await ctx.db.patch(a.caseId, {
        currentAmbulanceId: undefined,
        updatedAt: now,
      });
      await insertEvent(ctx, a.caseId, "assignment_declined", user, undefined, undefined, {
        assignment_id: assignmentId,
        reason: reason ?? null,
      });
    }
    await logAudit(ctx, user, "ambulance.respond", "ambulance_assignment", assignmentId, undefined, { accept, reason: reason ?? null }, a.caseId);
    return { ok: true, accepted: accept, caseNumber: c.caseNumber };
  },
});

export const createPreAlert = mutation({
  args: { caseId: v.id("emergencyCases"), summary: v.optional(v.string()) },
  handler: async (ctx, { caseId, summary }) => {
    const user = await requireDispatch(ctx);
    const c = await ctx.db.get(caseId);
    if (!c) throw new ConvexError("Case not found");
    if (!c.destinationHospitalId) {
      throw new ConvexError("Select a destination hospital first");
    }
    const now = Date.now();

    const [amb, reqs, catalog] = await Promise.all([
      c.currentAmbulanceId ? ctx.db.get(c.currentAmbulanceId) : null,
      ctx.db
        .query("emergencyRequirements")
        .withIndex("by_case", (q) => q.eq("caseId", caseId))
        .collect(),
      ctx.db.query("capabilityCatalog").collect(),
    ]);
    const meta = new Map(catalog.map((x) => [x.key, x]));
    const labels = reqs
      .map((r) => meta.get(r.capabilityKey))
      .filter((x): x is Doc<"capabilityCatalog"> => Boolean(x));
    const facilities = labels
      .filter((x) => ["facility", "bed", "equipment"].includes(x.kind))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((x) => x.label);
    const specialists = labels
      .filter((x) => x.kind === "specialist")
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((x) => x.label);

    const etaAt = c.currentEtaAt ?? now + 15 * 60_000;

    const preAlertId = await ctx.db.insert("preAlerts", {
      caseId,
      hospitalId: c.destinationHospitalId,
      status: "SENT",
      version: 1,
      clinicalSummary: summary ?? c.description,
      requiredFacilities: facilities,
      requiredSpecialists: specialists,
      ambulanceCallSign: amb?.callSign,
      etaAt,
      createdBy: user.userId,
      createdAt: now,
      sentAt: now,
      deliveredAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("preAlertEvents", {
      preAlertId,
      fromStatus: "DRAFT",
      toStatus: "SENT",
      actorId: user.userId,
      actorLabel: await actorLabel(ctx, user),
      note: "Pre-alert transmitted",
      payload: {},
      createdAt: now,
    });

    const incoming = await ctx.db
      .query("hospitalIncomingCases")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const i of incoming.filter(
      (x) => x.hospitalId === c.destinationHospitalId,
    )) {
      await ctx.db.patch(i._id, { preAlertId, etaAt, updatedAt: now });
    }

    await insertEvent(ctx, caseId, "pre_alert_sent", user, undefined, undefined, {
      pre_alert_id: preAlertId,
      hospital_id: c.destinationHospitalId,
      eta_at: etaAt,
    });
    await logAudit(ctx, user, "pre_alert.create", "pre_alert", preAlertId, undefined, { case_id: caseId }, caseId);

    return { ok: true, pre_alert_id: preAlertId, eta_at: etaAt };
  },
});

export const ackPreAlert = mutation({
  args: {
    preAlertId: v.id("preAlerts"),
    response: v.string(),
    note: v.optional(v.string()),
    missing: v.optional(v.array(v.string())),
  },
  handler: async (ctx, { preAlertId, response, note, missing }) => {
    const user = await requireStaff(ctx);
    const pa = await ctx.db.get(preAlertId);
    if (!pa) throw new ConvexError("Pre-alert not found");
    if (!isHospitalUserOf(user, pa.hospitalId) && !isDispatch(user)) {
      throw new ConvexError("Not authorized for this hospital");
    }

    const next = {
      accepted: "ACCEPTED",
      preparing: "PREPARING",
      ready: "READY",
      rejected: "REJECTED",
      clarification_requested: "ACKNOWLEDGED",
    }[response] as Doc<"preAlerts">["status"] | undefined;
    if (!next) throw new ConvexError(`Unknown response ${response}`);

    const now = Date.now();
    const patch: Partial<Doc<"preAlerts">> = {
      status: next,
      acknowledgedAt: pa.acknowledgedAt ?? now,
      updatedAt: now,
    };
    if (next === "ACCEPTED") patch.acceptedAt = now;
    if (next === "PREPARING") patch.preparingAt = now;
    if (next === "READY") patch.readyAt = now;
    if (next === "REJECTED") {
      patch.rejectedAt = now;
      patch.rejectionReason = note ?? pa.rejectionReason;
    }
    await ctx.db.patch(preAlertId, patch);

    await ctx.db.insert("preAlertEvents", {
      preAlertId,
      fromStatus: pa.status,
      toStatus: next,
      actorId: user.userId,
      actorLabel: await actorLabel(ctx, user),
      note,
      payload: { missing: missing ?? [] },
      createdAt: now,
    });
    await ctx.db.insert("hospitalAcknowledgements", {
      preAlertId,
      hospitalId: pa.hospitalId,
      response,
      note,
      missingResources: missing ?? [],
      acknowledgedBy: user.userId,
      acknowledgedByLabel: await actorLabel(ctx, user),
      createdAt: now,
    });

    if (next === "ACCEPTED") {
      const assignments = await ctx.db
        .query("emergencyAssignments")
        .withIndex("by_case", (q) => q.eq("caseId", pa.caseId))
        .collect();
      for (const a of assignments.filter(
        (x) => x.hospitalId === pa.hospitalId && x.status === "approved",
      )) {
        await ctx.db.patch(a._id, {
          status: "confirmed",
          confirmedAt: now,
          updatedAt: now,
        });
      }
    }

    if (next === "REJECTED") {
      const c = await ctx.db.get(pa.caseId);
      if (c && c.destinationHospitalId === pa.hospitalId) {
        await ctx.db.patch(c._id, {
          destinationHospitalId: undefined,
          currentEtaAt: undefined,
          updatedAt: now,
        });
        await applyTransition(
          ctx,
          user,
          c._id,
          "REROUTING",
          `Rejected by receiving hospital: ${note ?? "rejected"}`,
          { pre_alert_id: preAlertId, missing: missing ?? [] },
        );
      }
    }

    return { ok: true, status: next };
  },
});

export const updateCaseEta = mutation({
  args: { caseId: v.id("emergencyCases"), etaAt: v.string(), reason: v.optional(v.string()) },
  handler: async (ctx, { caseId, etaAt, reason }) => {
    const user = await requireStaff(ctx);
    const c = await ctx.db.get(caseId);
    if (!c) throw new ConvexError("Case not found");
    if (!(await canViewCase(ctx, user, caseId))) {
      throw new ConvexError("Not authorized");
    }
    const eta = Date.parse(etaAt);
    if (!Number.isFinite(eta)) throw new ConvexError("Invalid ETA");
    const previous = c.currentEtaAt;
    const now = Date.now();

    await ctx.db.patch(caseId, { currentEtaAt: eta, etaUpdatedAt: now, updatedAt: now });
    const alerts = await ctx.db
      .query("preAlerts")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const p of alerts.filter(
      (x) => !["REJECTED", "EXPIRED", "CANCELLED"].includes(x.status),
    )) {
      await ctx.db.patch(p._id, {
        previousEtaAt: p.etaAt,
        etaAt: eta,
        etaUpdatedAt: now,
        updatedAt: now,
      });
    }
    const incoming = await ctx.db
      .query("hospitalIncomingCases")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .collect();
    for (const i of incoming.filter((x) => x.status === "expected")) {
      await ctx.db.patch(i._id, { etaAt: eta, updatedAt: now });
    }
    await insertEvent(ctx, caseId, "eta_updated", user, undefined, undefined, {
      previous_eta_at: iso(previous),
      eta_at: iso(eta),
      reason: reason ?? "ETA updated",
    });
    await logAudit(ctx, user, "case.update_eta", "emergency_case", caseId, { eta_at: iso(previous) }, { eta_at: iso(eta) }, caseId);
    return { ok: true, previous_eta_at: iso(previous), eta_at: iso(eta) };
  },
});

export const recordHandoff = mutation({
  args: {
    caseId: v.id("emergencyCases"),
    clinician: v.optional(v.string()),
    notes: v.optional(v.string()),
    complete: v.boolean(),
  },
  handler: async (ctx, { caseId, clinician, notes, complete }) => {
    const user = await requireStaff(ctx);
    const c = await ctx.db.get(caseId);
    if (!c) throw new ConvexError("Case not found");
    if (!c.destinationHospitalId) throw new ConvexError("No destination hospital");
    if (
      !isHospitalUserOf(user, c.destinationHospitalId) &&
      !isDispatch(user) &&
      !(user.roles.includes("ambulance_crew") &&
        (await canViewCase(ctx, user, caseId)))
    ) {
      throw new ConvexError("Not authorized");
    }
    const now = Date.now();
    const existing = await ctx.db
      .query("clinicalHandoffs")
      .withIndex("by_case", (q) => q.eq("caseId", caseId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        receivingTeamConfirmed: true,
        receivingClinician: clinician ?? existing.receivingClinician,
        handoffStatus: complete ? "completed" : "in_progress",
        handoffAt: complete ? now : existing.handoffAt,
        notes: notes ?? existing.notes,
        recordedBy: user.userId,
        recordedByLabel: await actorLabel(ctx, user),
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("clinicalHandoffs", {
        caseId,
        hospitalId: c.destinationHospitalId,
        arrivedAt: c.arrivedHospitalAt ?? now,
        receivingTeamConfirmed: true,
        receivingClinician: clinician,
        handoffStatus: complete ? "completed" : "in_progress",
        handoffAt: complete ? now : undefined,
        notes,
        recordedBy: user.userId,
        recordedByLabel: await actorLabel(ctx, user),
        createdAt: now,
        updatedAt: now,
      });
    }

    if (complete) {
      await applyTransition(ctx, user, caseId, "HANDOFF_COMPLETED", "Handoff recorded", {
        clinician: clinician ?? null,
      });
    }
    return { ok: true };
  },
});

export const createHazard = mutation({
  args: {
    hazardType: v.string(),
    severity: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    lat: v.number(),
    lon: v.number(),
    affectedRadiusM: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireStaff(ctx);
    if (
      !isDispatch(user) &&
      !user.roles.includes("ambulance_crew")
    ) {
      throw new ConvexError("Not authorized");
    }
    const now = Date.now();
    const id = await ctx.db.insert("roadHazards", {
      hazardType: args.hazardType as Doc<"roadHazards">["hazardType"],
      severity: args.severity as Doc<"roadHazards">["severity"],
      title: args.title,
      description: args.description,
      lat: args.lat,
      lon: args.lon,
      affectedRadiusM: args.affectedRadiusM ?? 250,
      status: "active",
      source: "manual",
      sourceName: "Dispatcher report",
      reportedBy: user.userId,
      reportedByLabel: user.profile?.email ?? undefined,
      reportedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    await logAudit(ctx, user, "hazard.create", "road_hazard", id, undefined, {
      title: args.title,
      type: args.hazardType,
    });
    return { ok: true, id };
  },
});

export const clearHazard = mutation({
  args: { hazardId: v.id("roadHazards") },
  handler: async (ctx, { hazardId }) => {
    const user = await requireStaff(ctx);
    if (!isDispatch(user) && !user.roles.includes("ambulance_crew")) {
      throw new ConvexError("Not authorized");
    }
    const hazard = await ctx.db.get(hazardId);
    if (!hazard) throw new ConvexError("Hazard not found");
    const now = Date.now();
    await ctx.db.patch(hazardId, {
      status: "cleared",
      clearedAt: now,
      updatedAt: now,
    });
    await logAudit(ctx, user, "hazard.clear", "road_hazard", hazardId, { status: hazard.status }, { status: "cleared" });
    return { ok: true };
  },
});

async function sha256Hex(input: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function randomHex(bytes: number) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export const sessionForAction = internalQuery({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    return user
      ? { userId: user.userId, roles: user.roles, isActive: user.isActive }
      : null;
  },
});

export const insertFamilyToken = internalMutation({
  args: {
    caseId: v.id("emergencyCases"),
    tokenHash: v.string(),
    label: v.optional(v.string()),
    createdBy: v.string(),
    expiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    return await ctx.db.insert("familyAccessTokens", {
      caseId: args.caseId,
      tokenHash: args.tokenHash,
      label: args.label,
      createdBy: args.createdBy,
      createdAt: now,
      expiresAt: args.expiresAt,
      viewCount: 0,
    });
  },
});

export const createFamilyToken = action({
  args: {
    caseId: v.id("emergencyCases"),
    hours: v.optional(v.number()),
    label: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { caseId, hours, label },
  ): Promise<{
    ok: boolean;
    token: string;
    token_id: Id<"familyAccessTokens">;
    expires_at: string;
  }> => {
    const session = await ctx.runQuery(internal.lifecycle.sessionForAction, {});
    if (
      !session ||
      !session.isActive ||
      (!session.roles.includes("super_admin") &&
        !session.roles.includes("dispatcher"))
    ) {
      throw new ConvexError("Only dispatch staff can perform this action");
    }
    const raw = await randomHex(24);
    const tokenHash = await sha256Hex(raw);
    const h = Math.max(1, Math.min(hours ?? 72, 720));
    const expiresAt = Date.now() + h * 3600_000;
    const tokenId = await ctx.runMutation(internal.lifecycle.insertFamilyToken, {
      caseId,
      tokenHash,
      label,
      createdBy: session.userId,
      expiresAt,
    });
    return {
      ok: true,
      token: raw,
      token_id: tokenId,
      expires_at: new Date(expiresAt).toISOString(),
    };
  },
});

export const revokeFamilyToken = mutation({
  args: { tokenId: v.id("familyAccessTokens") },
  handler: async (ctx, { tokenId }) => {
    await requireDispatch(ctx);
    await ctx.db.patch(tokenId, { revokedAt: Date.now() });
    return { ok: true };
  },
});

export const familyView = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const hash = await sha256Hex(token);
    const t = await ctx.db
      .query("familyAccessTokens")
      .withIndex("by_hash", (q) => q.eq("tokenHash", hash))
      .unique();
    if (!t || t.revokedAt !== undefined || t.expiresAt <= Date.now()) {
      return { ok: false, error: "This link is invalid or has expired." };
    }
    await ctx.db.patch(t._id, {
      lastViewedAt: Date.now(),
      viewCount: t.viewCount + 1,
    });
    const c = await ctx.db.get(t.caseId);
    if (!c) return { ok: false, error: "This link is invalid or has expired." };
    const h = c.destinationHospitalId
      ? await ctx.db.get(c.destinationHospitalId)
      : null;
    const amb = c.currentAmbulanceId
      ? await ctx.db.get(c.currentAmbulanceId)
      : null;

    return {
      ok: true,
      case_number: c.caseNumber,
      category: c.category,
      status: c.status,
      status_label: c.status
        .replace(/_/g, " ")
        .toLowerCase()
        .replace(/\b\w/g, (m) => m.toUpperCase()),
      hospital: h
        ? { name: h.name, address: h.address ?? null, locality: h.locality ?? null }
        : null,
      ambulance: amb?.callSign ?? null,
      eta_at: iso(c.currentEtaAt),
      eta_updated_at: iso(c.etaUpdatedAt),
      created_at: new Date(c.createdAt).toISOString(),
      arrived_at: iso(c.arrivedHospitalAt),
      handoff_at: iso(c.handoffCompletedAt),
      is_closed: ["CLOSED", "CANCELLED"].includes(c.status),
      expires_at: new Date(t.expiresAt).toISOString(),
    };
  },
});
