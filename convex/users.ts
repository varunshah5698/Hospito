import { internalMutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireUser } from "./lib/authz";

export const createUser = internalMutation({
  args: {
    method: v.object({
      name: v.literal("usernamePassword"),
      profile: v.object({}),
    }),
  },
  returns: v.id("users"),
  handler: async (ctx) => {
    return await ctx.db.insert("users", {});
  },
});

export const session = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return {
      id: user.userId,
      email: user.profile?.email ?? null,
      fullName: user.profile?.fullName ?? null,
      roles: user.roles,
      primaryRole: user.primaryRole,
      hospitalIds: user.hospitalIds,
      ambulanceIds: user.ambulanceIds,
      isDemo: user.isDemo,
    };
  },
});

export const pendingPreAlerts = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    if (user.hospitalIds.length === 0) return 0;
    let count = 0;
    for (const hospitalId of user.hospitalIds) {
      const rows = await ctx.db
        .query("preAlerts")
        .withIndex("by_hospital", (q) => q.eq("hospitalId", hospitalId))
        .collect();
      count += rows.filter((p) =>
        ["SENT", "DELIVERED", "ACKNOWLEDGED"].includes(p.status),
      ).length;
    }
    return count;
  },
});

export const adminData = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    if (!user.roles.includes("super_admin")) {
      throw new Error("Only a super administrator can view this");
    }

    const [profiles, roles, orgs, hospitalUsers, integrations, audit, settings, templates, hospitals, ambulances, cases, hazards, preAlerts] =
      await Promise.all([
        ctx.db.query("profiles").collect(),
        ctx.db.query("userRoles").collect(),
        ctx.db.query("organizations").collect(),
        ctx.db.query("hospitalUsers").collect(),
        ctx.db.query("integrations").collect(),
        ctx.db.query("auditLogs").withIndex("by_created").order("desc").take(60),
        ctx.db.query("platformSettings").collect(),
        ctx.db.query("requirementTemplates").collect(),
        ctx.db.query("hospitals").collect(),
        ctx.db.query("ambulances").collect(),
        ctx.db.query("emergencyCases").collect(),
        ctx.db.query("roadHazards").collect(),
        ctx.db.query("preAlerts").collect(),
      ]);

    const hospitalName = new Map(hospitals.map((h) => [h._id, h.name]));
    const orgName = new Map(orgs.map((o) => [o._id, o.name]));
    const userHospital = new Map(
      hospitalUsers.map((h) => [h.userId, hospitalName.get(h.hospitalId) ?? null]),
    );

    return {
      users: profiles.map((p) => ({
        id: p._id,
        email: p.email ?? null,
        fullName: p.fullName ?? null,
        roles: roles.filter((r) => r.userId === p.userId).map((r) => r.role),
        isActive: p.isActive,
        isDemo: p.isDemo,
        organization: p.organizationId
          ? orgName.get(p.organizationId) ?? null
          : null,
        hospital: userHospital.get(p.userId) ?? null,
        createdAt: new Date(p.createdAt).toISOString(),
      })),
      organizations: orgs.map((o) => ({
        id: o._id,
        name: o.name,
        type: o.orgType,
        isSimulated: o.isSimulated,
      })),
      integrations: integrations.map((i) => ({
        key: i.key,
        name: i.name,
        category: i.category,
        provider: i.provider ?? null,
        status: i.status,
        lastSuccessAt: i.lastSuccessAt ? new Date(i.lastSuccessAt).toISOString() : null,
        lastAttemptAt: i.lastAttemptAt ? new Date(i.lastAttemptAt).toISOString() : null,
        lastError: i.lastError ?? null,
        notes: i.notes ?? null,
      })),
      audit: audit.map((a) => ({
        id: a._id as unknown as number,
        actorLabel: a.actorLabel ?? null,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId ?? null,
        caseId: a.caseId ?? null,
        createdAt: new Date(a.createdAt).toISOString(),
        before: a.before ?? null,
        after: a.after ?? null,
      })),
      settings: settings.map((s) => ({
        key: s.key,
        value: s.value,
        description: s.description ?? null,
        updatedAt: new Date(s.updatedAt).toISOString(),
      })),
      counts: {
        hospitals: hospitals.length,
        ambulances: ambulances.length,
        cases: cases.length,
        users: profiles.length,
        hazards: hazards.length,
        preAlerts: preAlerts.length,
      },
      requirementTemplates: templates.map((t) => ({
        category: t.category,
        capabilityKey: t.capabilityKey,
        level: t.requirementLevel,
        min: t.minQuantity,
        validationStatus: t.validationStatus,
        rationale: t.rationale ?? null,
      })),
    };
  },
});
