"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity, Building2, ClipboardList, Database, ScrollText, Settings2, ShieldCheck, Users,
} from "lucide-react";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui";
import { categoryMeta } from "@/lib/domain";
import { clockTime, cn, dateTime } from "@/lib/utils";
import type { AdminData } from "@/lib/data/admin";

const TABS = [
  { key: "users", label: "Users & roles", icon: Users },
  { key: "integrations", label: "Integrations", icon: Database },
  { key: "templates", label: "Requirement templates", icon: ClipboardList },
  { key: "audit", label: "Audit log", icon: ScrollText },
  { key: "settings", label: "Platform settings", icon: Settings2 },
] as const;

export function AdminWorkspace({ data }: { data: AdminData }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("users");

  return (
    <div className="space-y-5">
      <div>
        <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--color-orange)]">
          Platform administration
        </p>
        <h1 className="text-h1 text-[var(--color-plum)]">Administration</h1>
        <p className="mt-1.5 max-w-3xl text-[14px] leading-relaxed text-[var(--color-plum-600)]">
          Accounts, integrations, clinical requirement defaults and the audit trail. Every action here is
          server-side authorised and recorded.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {[
          { label: "Hospitals", value: data.counts.hospitals, icon: Building2 },
          { label: "Ambulances", value: data.counts.ambulances, icon: Activity },
          { label: "Cases", value: data.counts.cases, icon: ClipboardList },
          { label: "Pre-alerts", value: data.counts.preAlerts, icon: Activity },
          { label: "Hazards", value: data.counts.hazards, icon: ShieldCheck },
          { label: "Accounts", value: data.counts.users, icon: Users },
        ].map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.label} className="p-3">
              <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--color-plum-400)]">
                <Icon className="size-3.5" /> {s.label}
              </p>
              <p className="mt-1 text-[22px] font-semibold tnum text-[var(--color-plum)]">{s.value}</p>
            </Card>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-[var(--color-hairline)] pb-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium",
                tab === t.key ? "bg-[var(--color-plum)] text-white" : "text-[var(--color-plum-600)] hover:bg-[var(--color-lavender-soft)]",
              )}
            >
              <Icon className="size-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === "users" && (
        <Card className="overflow-hidden">
          <CardHeader title="Accounts" subtitle="Roles come from the database; a user cannot choose their own role" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left">
              <thead>
                <tr className="border-y border-[var(--color-hairline)] bg-[var(--color-canvas)]">
                  {["Name", "Email", "Roles", "Scope", "Status"].map((h) => (
                    <th key={h} className="px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--color-plum-400)]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.users.map((u) => (
                  <tr key={u.id} className="border-b border-[var(--color-hairline)] last:border-0">
                    <td className="px-3 py-2.5 text-[12.5px] font-medium text-[var(--color-plum)]">
                      {u.fullName ?? "—"}
                      {u.isDemo && <span className="ml-1.5 text-[9.5px] uppercase tracking-wide text-[var(--color-plum-400)]">demo</span>}
                    </td>
                    <td className="px-3 py-2.5 text-[11.5px] text-[var(--color-plum-600)]">{u.email}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {u.roles.map((r) => (
                          <Badge key={r} fg="var(--color-plum)" bg="var(--color-lavender-soft)">{r.replace(/_/g, " ")}</Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-[11.5px] text-[var(--color-plum-600)]">{u.hospital ?? u.organization ?? "—"}</td>
                    <td className="px-3 py-2.5">
                      <Badge fg={u.isActive ? "#1f8a5b" : "#c0392b"} bg={u.isActive ? "#e4f6ec" : "#fdeae7"}>
                        {u.isActive ? "active" : "disabled"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-[var(--color-hairline)] px-4 py-2.5 text-[11px] text-[var(--color-plum-400)]">
            New accounts are provisioned through invitations; the invited email receives the role. There is no
            self-service role selection anywhere in the product.
          </p>
        </Card>
      )}

      {tab === "integrations" && (
        <Card>
          <CardHeader title="Integrations" subtitle="What is actually connected, and what is not" />
          <div className="space-y-1.5 px-4 pb-4">
            {data.integrations.map((i) => (
              <div key={i.key} className="flex flex-wrap items-start justify-between gap-2 rounded-[var(--radius-tile)] border border-[var(--color-hairline)] px-3 py-2">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold text-[var(--color-plum)]">{i.name}</p>
                  <p className="text-[11px] text-[var(--color-plum-600)]">
                    {i.category} · {i.provider ?? "no provider"}
                  </p>
                  {i.notes && <p className="mt-0.5 text-[10.5px] text-[var(--color-plum-400)]">{i.notes}</p>}
                </div>
                <div className="text-right">
                  <Badge
                    fg={i.status === "configured" ? "#1f8a5b" : i.status === "degraded" ? "#8a4b00" : i.status === "error" ? "#c0392b" : "#6b6670"}
                    bg={i.status === "configured" ? "#e4f6ec" : i.status === "degraded" ? "#fdf1dc" : i.status === "error" ? "#fdeae7" : "#f0eef2"}
                  >
                    {i.status.replace("_", " ")}
                  </Badge>
                  <p className="mt-0.5 text-[10px] text-[var(--color-plum-400)]">
                    {i.lastSuccessAt ? `last ok ${clockTime(i.lastSuccessAt)}` : "never connected"}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "templates" && (
        <Card>
          <CardHeader
            title="Requirement templates"
            subtitle="Defaults per emergency category. These are NOT clinically validated."
          />
          <div className="overflow-x-auto px-4 pb-4">
            <table className="w-full min-w-[680px] text-left">
              <thead>
                <tr className="border-b border-[var(--color-hairline)]">
                  {["Category", "Capability", "Level", "Min", "Validation"].map((h) => (
                    <th key={h} className="py-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--color-plum-400)]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.requirementTemplates.map((t) => (
                  <tr key={`${t.category}-${t.capabilityKey}`} className="border-b border-[var(--color-hairline)] last:border-0">
                    <td className="py-1.5 text-[11.5px] text-[var(--color-plum)]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2 rounded-full" style={{ background: categoryMeta(t.category).color }} />
                        {categoryMeta(t.category).label}
                      </span>
                    </td>
                    <td className="py-1.5 text-[11.5px] text-[var(--color-plum-800)]">{t.capabilityKey.replace(/_/g, " ")}</td>
                    <td className="py-1.5">
                      <Badge fg={t.level === "essential" ? "#c0392b" : "#6b6670"} bg={t.level === "essential" ? "#fdeae7" : "#f0eef2"}>
                        {t.level}
                      </Badge>
                    </td>
                    <td className="py-1.5 text-[11.5px] tnum text-[var(--color-plum-800)]">{t.min}</td>
                    <td className="py-1.5">
                      <Badge fg="#8a4b00" bg="#fdf1dc">{t.validationStatus.replace(/_/g, " ")}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-plum-400)]">
              Every template is marked <code>default_unvalidated</code>. A medical stakeholder must review and mark
              them validated before clinical use; dispatch confirms requirements per case regardless.
            </p>
          </div>
        </Card>
      )}

      {tab === "audit" && (
        <Card>
          <CardHeader title="Audit log" subtitle="Most recent 60 actions across the platform" />
          <div className="max-h-[520px] overflow-y-auto px-4 pb-4">
            {data.audit.length === 0 ? (
              <EmptyState title="No audit entries" description="Actions will appear here as users work." />
            ) : (
              <ul className="space-y-1">
                {data.audit.map((a) => (
                  <li key={a.id} className="rounded-lg px-2 py-1.5 odd:bg-[var(--color-canvas)]">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-[11.5px] font-medium text-[var(--color-plum)]">
                        {a.action} <span className="text-[var(--color-plum-400)]">· {a.entityType}</span>
                      </p>
                      <p className="text-[10.5px] tnum text-[var(--color-plum-400)]">{dateTime(a.createdAt)}</p>
                    </div>
                    <p className="text-[10.5px] text-[var(--color-plum-600)]">
                      {a.actorLabel ?? "system"}
                      {a.caseId && (
                        <>
                          {" · "}
                          <Link href={`/emergencies/${a.caseId}`} className="underline underline-offset-2">case</Link>
                        </>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      )}

      {tab === "settings" && (
        <Card>
          <CardHeader title="Platform settings" subtitle="Non-secret configuration values" />
          <div className="space-y-1.5 px-4 pb-4">
            {data.settings.map((s) => (
              <div key={s.key} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg px-2 py-1.5 odd:bg-[var(--color-canvas)]">
                <div>
                  <p className="font-mono text-[11.5px] font-semibold text-[var(--color-plum)]">{s.key}</p>
                  {s.description && <p className="text-[10.5px] text-[var(--color-plum-400)]">{s.description}</p>}
                </div>
                <code className="rounded bg-[var(--color-tile)] px-2 py-0.5 text-[11px] text-[var(--color-plum-800)]">
                  {JSON.stringify(s.value)}
                </code>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
