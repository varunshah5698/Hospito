"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle, BedDouble, Building2, Check, Clock, History, MapPin, ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Card, CardHeader, EmptyState, Input, Select } from "@/components/ui";
import { EmergencyMap } from "@/components/maps/emergency-map";
import { categoryMeta, PROVENANCE_META, READINESS_META } from "@/lib/domain";
import { clockTime, relativeTime } from "@/lib/utils";
import { useMutation } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { HospitalProfile } from "@/lib/data/hospitals";

const STATUS_OPTIONS = {
  specialist: ["available", "on_call", "unavailable", "unknown"],
  equipment: ["operational", "limited", "unavailable", "unknown"],
  facility: ["available", "limited", "unavailable", "unknown"],
} as const;

const RECEIVING_META: Record<string, { label: string; fg: string; bg: string }> = {
  accepting: { label: "Accepting", fg: "#1f8a5b", bg: "#e4f6ec" },
  restricted: { label: "Restricted", fg: "#8a4b00", bg: "#fdf1dc" },
  diverting: { label: "Diverting", fg: "#c0392b", bg: "#fdeae7" },
  closed: { label: "Closed", fg: "#c0392b", bg: "#fdeae7" },
  unknown: { label: "Unknown", fg: "#6b6670", bg: "#f0eef2" },
};

const RECEIVING_OPTIONS = ["accepting", "restricted", "diverting", "closed"] as const;

const PURPOSE_RULES = [
  {
    icon: BedDouble,
    title: "Report what is true right now",
    body: "Update ICU and bed counts, specialists, facilities, equipment and receiving status as they change.",
  },
  {
    icon: AlertTriangle,
    title: "Unknown is never available",
    body: "Dispatch skips hospitals whose required capability is unconfirmed or stale. A blank count is treated as not reported.",
  },
  {
    icon: History,
    title: "Every update is attributed",
    body: "Each change is logged with your name and the previous value, and is visible to the dispatch team.",
  },
  {
    icon: ShieldCheck,
    title: "The public view stays read-only",
    body: "Mumbai can see your hospital's readiness on the public page — never patient identity or clinical notes.",
  },
];

type Resource = HospitalProfile["resources"][number];

function titleCase(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function HospitalProfileView({ profile }: { profile: HospitalProfile }) {
  const router = useRouter();
  const updateResource = useMutation(api.hospitalOps.updateResource);
  const updateStatus = useMutation(api.hospitalOps.updateStatus);
  const updateReceivingStatus = useMutation(api.hospitalOps.updateReceivingStatus);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [drafts, setDrafts] = useState<Record<string, { available: string; total: string }>>({});

  const h = profile.hospital;
  const meta = READINESS_META[profile.readiness?.level ?? "unknown"] ?? READINESS_META.unknown;
  const receiving = RECEIVING_META[h.receivingStatus] ?? RECEIVING_META.unknown;
  const icu = profile.resources.find((r) => r.key === "icu_bed");
  const bedsFree = profile.resources.reduce((sum, r) => sum + (r.available ?? 0), 0);
  const specialistsAvailable = profile.specialists.filter((s) => s.status === "available").length;
  const specialistsOnCall = profile.specialists.filter((s) => s.status === "on_call").length;
  const facilitiesAvailable = profile.capabilities.filter((c) => c.status === "available").length;
  const equipmentOperational = profile.equipment.filter((e) => e.status === "operational").length;

  const kpis = [
    {
      label: "ICU beds",
      value: icu && icu.available !== null ? `${icu.available} / ${icu.total ?? "?"}` : "—",
      hint: icu && icu.available !== null ? `available of total · reported ${relativeTime(icu.reportedAt)}` : "not reported yet",
    },
    { label: "Beds reported free", value: String(bedsFree), hint: `across ${profile.resources.length} bed types` },
    {
      label: "Specialists available",
      value: String(specialistsAvailable),
      hint: `${specialistsOnCall} on call · ${profile.specialists.length} specialties`,
    },
    {
      label: "Facilities available",
      value: String(facilitiesAvailable),
      hint: `of ${profile.capabilities.length} emergency capabilities`,
    },
    {
      label: "Equipment operational",
      value: String(equipmentOperational),
      hint: `of ${profile.equipment.length} equipment types`,
    },
    {
      label: "Incoming emergencies",
      value: String(profile.incoming.length),
      hint: profile.incoming.length ? "expected or arrived" : "none expected",
    },
  ];

  function draftFor(r: Resource) {
    return (
      drafts[r.key] ?? {
        available: r.available === null ? "" : String(r.available),
        total: r.total === null ? "" : String(r.total),
      }
    );
  }

  function updateDraft(r: Resource, patch: Partial<{ available: string; total: string }>) {
    setDrafts((prev) => ({ ...prev, [r.key]: { ...draftFor(r), ...patch } }));
  }

  function isDirty(r: Resource) {
    const d = draftFor(r);
    return (
      d.available !== (r.available === null ? "" : String(r.available)) ||
      d.total !== (r.total === null ? "" : String(r.total))
    );
  }

  async function saveResource(key: string, d: { available: string; total: string }) {
    setBusy(key);
    try {
      await updateResource({
        hospitalId: h.id as Id<"hospitals">,
        resourceKey: key,
        availableCount: d.available === "" ? null : Number(d.available),
        totalCount: d.total === "" ? null : Number(d.total),
      });
      toast.success("Bed count updated", { description: "Recorded with your name and the previous value." });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update the bed count.");
    } finally {
      setBusy(null);
    }
  }

  async function saveStatus(key: string, kind: "specialist" | "equipment" | "facility", status: string) {
    setBusy(key);
    try {
      await updateStatus({
        hospitalId: h.id as Id<"hospitals">,
        kind: kind === "specialist" ? "specialist" : kind === "equipment" ? "equipment" : "capability",
        key,
        status,
        note: reason || undefined,
      });
      toast.success("Readiness updated");
      setReason("");
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update readiness.");
    } finally {
      setBusy(null);
    }
  }

  async function setReceiving(status: string) {
    setBusy("receiving");
    try {
      await updateReceivingStatus({
        hospitalId: h.id as Id<"hospitals">,
        status,
        note: reason || undefined,
      });
      toast.success(`Receiving status set to ${status}`);
      setReason("");
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update receiving status.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header — same composition as the public network view */}
      <div id="overview" className="scroll-mt-24 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--color-orange)]">
            Hospital desk
          </p>
          <h1 className="text-h1 text-[var(--color-plum)]">{h.name}</h1>
          <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-[var(--color-plum-600)]">
            Your purpose here is simple: keep what this hospital can actually take right now honest. Update ICU and bed
            counts, specialists, facilities, equipment and receiving status — dispatchers route emergencies using only
            what your record confirms.
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--color-plum-600)]">
            <span className="inline-flex items-center gap-1">
              <Building2 className="size-3.5" /> {titleCase(h.type)}
            </span>
            <span>
              {h.locality ?? "Mumbai"}
              {h.wardCode ? ` · Ward ${h.wardCode}` : ""}
            </span>
            <Badge
              fg={h.verification === "verified" ? "#1f8a5b" : "#8a4b00"}
              bg={h.verification === "verified" ? "#e4f6ec" : "#fdf1dc"}
            >
              {h.verification === "verified" ? "Verified record" : "Unverified record"}
            </Badge>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge fg={receiving.fg} bg={receiving.bg} dot>
            Receiving · {receiving.label}
          </Badge>
          <Badge fg={meta.fg} bg={meta.bg} dot>
            Readiness · {meta.label}
          </Badge>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {kpis.map((k) => (
          <Card key={k.label} className="p-4">
            <p className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--color-plum-400)]">
              {k.label}
            </p>
            <p className="text-metric mt-2 text-[var(--color-plum)]">{k.value}</p>
            <p className="mt-2 text-[11px] leading-snug text-[var(--color-plum-400)]">{k.hint}</p>
          </Card>
        ))}
      </div>

      {/* Capacity desk + incoming */}
      <div id="capacity" className="scroll-mt-24 grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--color-plum)]">
                  Receiving status
                </h2>
                <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--color-plum-600)]">
                  What dispatch sees first. Every change is logged with your name and the previous value.
                </p>
              </div>
              <div className="text-right">
                <Badge fg={receiving.fg} bg={receiving.bg} dot>
                  {receiving.label}
                </Badge>
                <p className="mt-1 text-[10.5px] text-[var(--color-plum-400)]">
                  updated {relativeTime(h.receivingUpdatedAt)}
                </p>
              </div>
            </div>
            {profile.canEdit ? (
              <div className="mt-4 space-y-3">
                <div>
                  <label
                    htmlFor="note"
                    className="mb-1.5 block text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--color-plum-400)]"
                  >
                    Note (optional)
                  </label>
                  <Input
                    id="note"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. ICU full, diverting trauma"
                    className="h-10 py-0"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {RECEIVING_OPTIONS.map((s) => (
                    <Button
                      key={s}
                      size="sm"
                      variant={h.receivingStatus === s ? "primary" : "secondary"}
                      onClick={() => setReceiving(s)}
                      loading={busy === "receiving"}
                      className="capitalize"
                    >
                      {s}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mt-3 rounded-xl bg-[var(--color-canvas)] px-3 py-2 text-[11.5px] leading-relaxed text-[var(--color-plum-600)]">
                {h.receivingNote ? `Note: ${h.receivingNote}` : "Read-only view — hospital staff can change this status."}
              </p>
            )}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Bed & ICU availability"
              subtitle="Counts are what your hospital reports — dispatch treats unreported beds as unknown, never available."
              action={
                <Badge
                  fg={profile.canEdit ? "#1f8a5b" : "#6b6670"}
                  bg={profile.canEdit ? "#e4f6ec" : "#f0eef2"}
                  dot
                >
                  {profile.canEdit ? "Update access" : "Read-only"}
                </Badge>
              }
            />
            <ul className="divide-y divide-[var(--color-hairline)] border-t border-[var(--color-hairline)]">
              {profile.resources.map((r) => {
                const d = draftFor(r);
                const dirty = isDirty(r);
                const prov = PROVENANCE_META[r.provenance];
                return (
                  <li
                    key={r.key}
                    className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--color-lavender-soft)] text-[var(--color-plum)]">
                        <BedDouble className="size-4" strokeWidth={1.9} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-[var(--color-plum)]">{r.label}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10.5px] text-[var(--color-plum-400)]">
                          <span>
                            {r.available === null ? "Not reported" : `${r.available} available of ${r.total ?? "?"}`}
                          </span>
                          <span>· {relativeTime(r.reportedAt)} ·</span>
                          <Badge fg={prov?.fg} bg={prov?.bg} className="px-1.5 py-0.5 text-[9.5px]">
                            {prov?.label ?? r.provenance}
                          </Badge>
                        </p>
                      </div>
                    </div>
                    {profile.canEdit ? (
                      <div className="flex flex-wrap items-end gap-2 sm:justify-end">
                        <div>
                          <label
                            htmlFor={`avail-${r.key}`}
                            className="mb-1 block text-[9.5px] font-semibold uppercase tracking-[0.09em] text-[var(--color-plum-400)]"
                          >
                            Available
                          </label>
                          <Input
                            id={`avail-${r.key}`}
                            type="number"
                            min={0}
                            inputMode="numeric"
                            value={d.available}
                            onChange={(e) => updateDraft(r, { available: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && dirty) void saveResource(r.key, d);
                            }}
                            className="h-10 w-20 px-2 py-0 text-center text-[14px] font-semibold tnum"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`total-${r.key}`}
                            className="mb-1 block text-[9.5px] font-semibold uppercase tracking-[0.09em] text-[var(--color-plum-400)]"
                          >
                            Total
                          </label>
                          <Input
                            id={`total-${r.key}`}
                            type="number"
                            min={0}
                            inputMode="numeric"
                            value={d.total}
                            onChange={(e) => updateDraft(r, { total: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && dirty) void saveResource(r.key, d);
                            }}
                            className="h-10 w-20 px-2 py-0 text-center text-[14px] font-semibold tnum"
                          />
                        </div>
                        <Button
                          size="sm"
                          onClick={() => saveResource(r.key, d)}
                          loading={busy === r.key}
                          disabled={!dirty}
                          aria-label={`Save ${r.label}`}
                        >
                          {busy !== r.key && <Check className="size-3.5" />} Save
                        </Button>
                      </div>
                    ) : (
                      <p className="text-[14px] font-semibold tabular-nums text-[var(--color-plum)]">
                        {r.available ?? "—"}{" "}
                        <span className="text-[11px] font-normal text-[var(--color-plum-400)]">/ {r.total ?? "—"}</span>
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="border-t border-[var(--color-hairline)] px-5 py-3 text-[10.5px] leading-relaxed text-[var(--color-plum-400)]">
              Leave a field blank to mark it not reported. Available cannot exceed total. Saved counts replace the
              simulated value with a named manual entry and are visible to dispatch immediately.
            </p>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Incoming emergencies"
              subtitle={
                profile.incoming.length
                  ? `${profile.incoming.length} expected or arrived`
                  : "Cases routed to this hospital"
              }
              action={<Badge fg="#8a4b00" bg="#fdf1dc">Simulated</Badge>}
            />
            {profile.incoming.length === 0 ? (
              <EmptyState
                title="No incoming patients"
                description="Cases appear here once a dispatcher approves this hospital as the destination."
              />
            ) : (
              <ul className="divide-y divide-[var(--color-hairline)] px-5 pb-4">
                {profile.incoming.map((i) => (
                  <li key={i.caseId} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/emergencies/${i.caseId}`}
                        className="font-mono text-[10.5px] text-[var(--color-plum-400)] hover:text-[var(--color-plum)] hover:underline"
                      >
                        {i.caseNumber}
                      </Link>
                      <span className="rounded-full bg-[var(--color-plum)]/[0.06] px-2 py-0.5 text-[9px] font-bold tracking-[0.06em] text-[var(--color-plum)]">
                        pre-alert · {(i.preAlertStatus ?? "not sent").toLowerCase()}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[13px] font-semibold text-[var(--color-plum)]">
                      {categoryMeta(i.category).label}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px]">
                      <span className="text-[var(--color-plum-400)]">{titleCase(i.status)}</span>
                      <span className="flex items-center gap-1 font-semibold text-[var(--color-plum)]">
                        <Clock className="size-3" /> {i.etaAt ? clockTime(i.etaAt) : "—"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Location & data provenance"
              subtitle="Where this hospital is and where the record comes from"
              action={<Badge fg="#68409e" bg="#efe9f7">OpenStreetMap</Badge>}
            />
            <EmergencyMap
              className="h-[200px] w-full rounded-none border-0 border-t border-[var(--color-hairline)]"
              center={h.lat !== null && h.lon !== null ? [h.lon, h.lat] : undefined}
              zoom={15}
              markers={
                h.lat !== null && h.lon !== null
                  ? [{ id: h.id, lat: h.lat, lon: h.lon, kind: "hospital", label: h.shortName ?? h.name, color: receiving.fg }]
                  : []
              }
            />
            <div className="border-t border-[var(--color-hairline)] px-5 py-4">
              <dl className="space-y-1 text-[11.5px]">
                {h.address ? <Row k="Address" v={h.address} /> : null}
                <Row k="Feed type" v={h.feedType.replace(/_/g, " ")} />
                <Row k="Feed state" v={h.simFeedState} />
                <Row k="Source" v={h.sourceName ?? "—"} />
                <Row k="Source ref" v={h.sourceRef ?? "—"} />
                <Row k="Retrieved" v={h.sourceRetrievedAt ? clockTime(h.sourceRetrievedAt) : "—"} />
                <Row k="Receiving updated" v={relativeTime(h.receivingUpdatedAt)} />
              </dl>
              <p className="mt-2 text-[10.5px] leading-relaxed text-[var(--color-plum-400)]">
                Hospital name and coordinates are real OpenStreetMap data. Capacity, specialist and equipment values are
                simulated for this demonstration unless you update them.
              </p>
            </div>
          </Card>
        </div>
      </div>

      {/* Specialists, facilities, equipment */}
      <div id="capabilities" className="scroll-mt-24 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader
            title="Specialists on duty"
            subtitle="Duty status as reported by your hospital"
            action={<Badge fg="#1f8a5b" bg="#e4f6ec">{specialistsAvailable} available</Badge>}
          />
          <ul className="divide-y divide-[var(--color-hairline)] border-t border-[var(--color-hairline)] px-5 pb-2">
            {profile.specialists.map((s) => (
              <li key={s.key} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-medium text-[var(--color-plum)]">{s.label}</p>
                  <p className="text-[10.5px] text-[var(--color-plum-400)]">reported {relativeTime(s.reportedAt)}</p>
                </div>
                {profile.canEdit ? (
                  <Select
                    value={s.status}
                    onChange={(e) => saveStatus(s.key, "specialist", e.target.value)}
                    className="w-auto shrink-0 py-1 text-[11.5px]"
                    aria-label={`${s.label} status`}
                  >
                    {STATUS_OPTIONS.specialist.map((o) => (
                      <option key={o} value={o}>
                        {o.replace("_", " ")}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Badge fg={PROVENANCE_META[s.provenance]?.fg} bg={PROVENANCE_META[s.provenance]?.bg}>
                    {s.status.replace("_", " ")} · {PROVENANCE_META[s.provenance]?.label ?? s.provenance}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader
            title="Facilities"
            subtitle="Emergency capabilities offered right now"
            action={<Badge fg="#1f8a5b" bg="#e4f6ec">{facilitiesAvailable} available</Badge>}
          />
          <ul className="divide-y divide-[var(--color-hairline)] border-t border-[var(--color-hairline)] px-5 pb-2">
            {profile.capabilities.map((c) => (
              <li key={c.key} className="flex items-center justify-between gap-3 py-2.5">
                <p className="min-w-0 truncate text-[12.5px] font-medium text-[var(--color-plum)]">{c.label}</p>
                {profile.canEdit ? (
                  <Select
                    value={c.status}
                    onChange={(e) => saveStatus(c.key, "facility", e.target.value)}
                    className="w-auto shrink-0 py-1 text-[11.5px]"
                    aria-label={`${c.label} status`}
                  >
                    {STATUS_OPTIONS.facility.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Badge fg={PROVENANCE_META[c.provenance]?.fg} bg={PROVENANCE_META[c.provenance]?.bg}>
                    {c.status} · {PROVENANCE_META[c.provenance]?.label ?? c.provenance}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader
            title="Equipment"
            subtitle="Operational status of equipment you report"
            action={<Badge fg="#1f8a5b" bg="#e4f6ec">{equipmentOperational} operational</Badge>}
          />
          <ul className="divide-y divide-[var(--color-hairline)] border-t border-[var(--color-hairline)] px-5 pb-2">
            {profile.equipment.map((e) => (
              <li key={e.key} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-medium text-[var(--color-plum)]">{e.label}</p>
                  <p className="text-[10.5px] text-[var(--color-plum-400)]">
                    {e.available ?? "?"} available · reported {relativeTime(e.reportedAt)}
                  </p>
                </div>
                {profile.canEdit ? (
                  <Select
                    value={e.status}
                    onChange={(ev) => saveStatus(e.key, "equipment", ev.target.value)}
                    className="w-auto shrink-0 py-1 text-[11.5px]"
                    aria-label={`${e.label} status`}
                  >
                    {STATUS_OPTIONS.equipment.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Badge fg={PROVENANCE_META[e.provenance]?.fg} bg={PROVENANCE_META[e.provenance]?.bg}>
                    {e.status} · {PROVENANCE_META[e.provenance]?.label ?? e.provenance}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* History, snapshots and purpose */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card id="history" className="scroll-mt-24">
          <CardHeader title="Change log" subtitle="Who changed what, when, and from what value" />
          {profile.history.length === 0 ? (
            <EmptyState title="No changes recorded" description="Updates to capacity and specialists will appear here." />
          ) : (
            <ul className="divide-y divide-[var(--color-hairline)] border-t border-[var(--color-hairline)] px-5">
              {profile.history.map((e) => (
                <li key={e.id} className="py-3 last:pb-4">
                  <p className="text-[12px] font-semibold text-[var(--color-plum)]">
                    {e.itemKey.replace(/_/g, " ")}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--color-plum-600)]">
                    {clockTime(e.changedAt)} · {e.changedBy ?? "system"} · {e.reason ? e.reason.replace(/_/g, " ") : "update"}
                  </p>
                  <p className="mt-0.5 break-all font-mono text-[10px] text-[var(--color-plum-400)]">
                    {JSON.stringify(e.oldValue)} → {JSON.stringify(e.newValue)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card id="snapshots" className="scroll-mt-24">
          <CardHeader title="Readiness snapshots" subtitle="Last 24 hourly captures" />
          {profile.snapshots.length === 0 ? (
            <EmptyState title="No snapshots" description="Snapshots are captured hourly." />
          ) : (
            <ul className="divide-y divide-[var(--color-hairline)] border-t border-[var(--color-hairline)] px-5">
              {profile.snapshots.map((s) => {
                const m = READINESS_META[s.level] ?? READINESS_META.unknown;
                return (
                  <li key={s.capturedAt} className="flex items-center justify-between gap-2 py-2.5">
                    <span className="text-[11.5px] tnum text-[var(--color-plum-600)]">{clockTime(s.capturedAt)}</span>
                    <span className="text-[11.5px] text-[var(--color-plum-800)]">
                      ICU {s.icuAvailable ?? "?"} · {s.specialists ?? "?"} specialists
                    </span>
                    <Badge fg={m.fg} bg={m.bg}>
                      {m.label}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card id="purpose" className="scroll-mt-24">
          <CardHeader title="How this desk works" subtitle="Purpose & ground rules" />
          <ul className="space-y-3 px-5 pb-5">
            {PURPOSE_RULES.map((rule) => (
              <li key={rule.title} className="flex items-start gap-3">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--color-lavender-soft)] text-[var(--color-plum)]">
                  <rule.icon className="size-4" strokeWidth={1.9} />
                </span>
                <div>
                  <p className="text-[12px] font-semibold text-[var(--color-plum)]">{rule.title}</p>
                  <p className="text-[11px] leading-snug text-[var(--color-plum-600)]">{rule.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Provenance strip — mirrors the public view footer bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[var(--color-hairline)] bg-white px-4 py-3">
        <p className="flex items-center gap-2 text-[11px] text-[var(--color-plum-600)]">
          <MapPin className="size-3.5 text-[var(--color-orange)]" />
          {h.address ? `${h.address} · ` : ""}Hospital name & location © OpenStreetMap contributors
        </p>
        <span className="flex items-center gap-1.5 text-[10.5px] text-[var(--color-plum-400)]">
          <Clock className="size-3.5" /> Changes reach dispatch matching as soon as you save
        </span>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 px-1 pb-4 text-[10.5px] text-[var(--color-plum-400)]">
        <p>Hospito · Mumbai emergency network · hospital desk</p>
        <p>Simulated demonstration capacity · updates are logged · not a clinical decision-support device</p>
      </footer>

      {pending && <p className="text-[11px] text-[var(--color-plum-400)]">Refreshing…</p>}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[var(--color-plum-400)]">{k}</dt>
      <dd className="text-right text-[var(--color-plum-800)]">{v}</dd>
    </div>
  );
}
