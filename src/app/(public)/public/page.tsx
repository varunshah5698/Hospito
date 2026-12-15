import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BedDouble,
  BellRing,
  Building2,
  Check,
  Clock,
  Construction,
  Droplets,
  HeartPulse,
  MapPin,
  Radio,
  Route,
  ShieldCheck,
  Siren,
  TrafficCone,
  TriangleAlert,
} from "lucide-react";
import { Badge, Card, CardHeader } from "@/components/ui";
import { EmergencyMap, type MapMarker } from "@/components/maps/emergency-map";
import { PublicShell } from "@/components/public/public-shell";
import { TrackCase } from "@/components/public/track-case";
import { getLiveIncidentFeed } from "@/lib/traffic";
import { cn } from "@/lib/utils";

// Live TomTom incidents are read per request; a static snapshot would go stale.
export const instant = false;

export const metadata = {
  title: "Public network view · Golden Hour",
  description:
    "A read-only dashboard of Mumbai's emergency-response network: hospital readiness, dispatch activity, road incidents and family case tracking.",
};

const READINESS = {
  ready: { label: "Ready", fg: "#1f8a5b", bg: "#e4f6ec" },
  limited: { label: "Limited", fg: "#b26a00", bg: "#fdf1dc" },
  unavailable: { label: "Unavailable", fg: "#c0392b", bg: "#fdeae7" },
  unknown: { label: "Unknown", fg: "#6b6670", bg: "#f0eef2" },
} as const;

const HOSPITALS: Array<{
  name: string;
  short: string;
  locality: string;
  type: string;
  readiness: keyof typeof READINESS;
  icu: string;
  updated: string;
  lat: number;
  lon: number;
}> = [
  { name: "KEM Hospital", short: "KEM", locality: "Parel", type: "Municipal", readiness: "ready", icu: "12 / 20", updated: "4 min ago", lat: 19.00056, lon: 72.84058 },
  { name: "Sion Hospital", short: "Sion", locality: "Sion", type: "Municipal", readiness: "ready", icu: "8 / 16", updated: "7 min ago", lat: 19.03636, lon: 72.85921 },
  { name: "B.Y.L. Nair Hospital", short: "Nair", locality: "Mumbai Central", type: "Municipal", readiness: "limited", icu: "3 / 14", updated: "11 min ago", lat: 18.97422, lon: 72.82192 },
  { name: "J. J. Hospital", short: "J.J.", locality: "Byculla", type: "State", readiness: "ready", icu: "9 / 12", updated: "3 min ago", lat: 18.96386, lon: 72.83479 },
  { name: "St George Hospital", short: "St George", locality: "Fort", type: "State", readiness: "limited", icu: "2 / 8", updated: "16 min ago", lat: 18.94069, lon: 72.83788 },
  { name: "Rajawadi Hospital", short: "Rajawadi", locality: "Ghatkopar", type: "Municipal", readiness: "ready", icu: "6 / 10", updated: "5 min ago", lat: 19.07877, lon: 72.90137 },
  { name: "Bombay Hospital", short: "Bombay", locality: "Marine Lines", type: "Private", readiness: "ready", icu: "14 / 24", updated: "2 min ago", lat: 18.94078, lon: 72.82792 },
  { name: "Kasturba Hospital", short: "Kasturba", locality: "Chinchpokli", type: "Municipal", readiness: "limited", icu: "1 / 6", updated: "19 min ago", lat: 18.98419, lon: 72.83003 },
];

const CASES = [
  { id: "GH-2417", category: "Cardiac", from: "Dadar", to: "Kokilaben", eta: "6 min", status: "En route", level: "P1" },
  { id: "GH-2416", category: "Trauma", from: "Andheri", to: "Cooper", eta: "Arrived", status: "Handoff", level: "P1" },
  { id: "GH-2415", category: "Stroke", from: "Byculla", to: "KEM", eta: "9 min", status: "Pre-alerted", level: "P2" },
];

const FALLBACK_HAZARDS = [
  { icon: TriangleAlert, title: "Waterlogging", where: "Hindmata junction", time: "12 min ago" },
  { icon: Route, title: "Road closure", where: "Western Express Highway, Andheri", time: "25 min ago" },
  { icon: TriangleAlert, title: "Diversion", where: "Sion–Dharavi link road", time: "8 min ago" },
];

const INCIDENT_ICON: Record<string, React.ElementType> = {
  accident: TriangleAlert,
  congestion: TrafficCone,
  road_closure: Route,
  construction: Construction,
  flooding: Droplets,
  waterlogging: Droplets,
  other: MapPin,
};

const SAFETY = [
  {
    icon: Siren,
    title: "Call 108 in an emergency",
    body: "This dashboard is informational. It does not dispatch help.",
  },
  {
    icon: ShieldCheck,
    title: "Capacity is simulated",
    body: "Bed counts and rosters are demonstration data, labelled on every row.",
  },
  {
    icon: Radio,
    title: "No patient identity",
    body: "The public view excludes clinical notes, names and tracking tokens.",
  },
  {
    icon: Check,
    title: "A human confirms",
    body: "Destinations and routing changes are approved by a dispatcher.",
  },
];

function ReadinessPill({ readiness, className }: { readiness: keyof typeof READINESS; className?: string }) {
  const meta = READINESS[readiness];
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold",
        className,
      )}
      style={{ color: meta.fg, background: meta.bg }}
    >
      <span className="size-1.5 rounded-full" style={{ background: meta.fg }} />
      {meta.label}
    </span>
  );
}

function clock(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

export default async function PublicNetworkPage() {
  const { incidents, total } = await getLiveIncidentFeed();
  const live = Boolean(process.env.TOMTOM_API_KEY);
  const readyCount = HOSPITALS.filter((h) => h.readiness === "ready").length;

  const markers: MapMarker[] = HOSPITALS.map((h) => ({
    id: h.short,
    lat: h.lat,
    lon: h.lon,
    kind: "hospital",
    label: h.short,
    color: READINESS[h.readiness].fg,
  }));

  const roadRows = incidents.length
    ? incidents.slice(0, 5).map((i) => ({
        id: i.id,
        icon: INCIDENT_ICON[i.type] ?? MapPin,
        title: i.title,
        where: i.description ?? i.type.replace(/_/g, " "),
        time: clock(i.reportedAt),
        severity: i.severity,
      }))
    : FALLBACK_HAZARDS.map((h) => ({
        id: h.title + h.where,
        icon: h.icon,
        title: h.title,
        where: h.where,
        time: h.time,
        severity: null,
      }));

  const kpis = [
    { label: "Hospitals in network", value: "115", hint: "24 BMC wards covered" },
    { label: "Ready now", value: String(readyCount), hint: `of ${HOSPITALS.length} shown in this view` },
    { label: "Ambulances active", value: "18", hint: "8 available · 6 en route" },
    { label: "Active emergencies", value: String(CASES.length), hint: "1 handoff in progress" },
    {
      label: "Road incidents",
      value: live ? String(total) : "—",
      hint: live ? "TomTom live feed · worst 120 shown" : "Live feed not configured",
    },
    { label: "BMC wards", value: "24", hint: "Real OSM boundaries" },
  ];

  return (
    <PublicShell live={live}>
      <div className="space-y-5">
        {/* Header */}
        <div id="overview" className="scroll-mt-24 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--color-orange)]">
              Public network view
            </p>
            <h1 className="text-h1 text-[var(--color-plum)]">Mumbai, right now</h1>
            <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-[var(--color-plum-600)]">
              Hospital readiness, dispatch activity and road conditions across the network. Read-only — capacity is
              simulated and labelled, traffic data is live.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge fg="#1f8a5b" bg="#e4f6ec" dot>
              Read-only public view
            </Badge>
            {live && (
              <Badge fg="#68409e" bg="#efe9f7" dot>
                TomTom traffic live
              </Badge>
            )}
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

        {/* Map + activity */}
        <div id="activity" className="scroll-mt-24 grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          <Card className="overflow-hidden">
            <CardHeader
              title="Network map"
              subtitle="Hospitals by readiness · live congestion overlay"
              action={<Badge fg="#68409e" bg="#efe9f7">OpenStreetMap</Badge>}
            />
            <EmergencyMap
              markers={markers}
              fitTo={HOSPITALS.map((h) => [h.lon, h.lat] as [number, number])}
              className="h-[420px] w-full rounded-none border-0 border-t border-[var(--color-hairline)]"
            />
            <div className="flex flex-wrap items-center gap-3 border-t border-[var(--color-hairline)] px-4 py-2.5">
              {Object.entries(READINESS).slice(0, 3).map(([key, meta]) => (
                <span key={key} className="inline-flex items-center gap-1.5 text-[10.5px] text-[var(--color-plum-600)]">
                  <span className="size-2 rounded-full" style={{ background: meta.fg }} /> {meta.label}
                </span>
              ))}
              <span className="ml-auto text-[10.5px] text-[var(--color-plum-400)]">
                {live ? "Traffic flow © TomTom" : "Traffic overlay unavailable"}
              </span>
            </div>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader
                title="In progress"
                subtitle={`${CASES.length} active emergencies`}
                action={<Badge fg="#8a4b00" bg="#fdf1dc">Simulated</Badge>}
              />
              <ul className="divide-y divide-[var(--color-hairline)] px-5 pb-4">
                {CASES.map((c) => (
                  <li key={c.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-[10.5px] text-[var(--color-plum-400)]">{c.id}</p>
                      <span className="rounded-full bg-[var(--color-plum)]/[0.06] px-2 py-0.5 text-[9px] font-bold tracking-[0.06em] text-[var(--color-plum)]">
                        {c.level}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[13px] font-semibold text-[var(--color-plum)]">{c.category}</p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--color-plum-600)]">
                      {c.from} <ArrowRight className="size-3" /> {c.to}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px]">
                      <span className="text-[var(--color-plum-400)]">{c.status}</span>
                      <span className="font-semibold text-[var(--color-plum)]">{c.eta}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader
                title="Fleet status"
                subtitle="18 registered ambulances"
                action={<Badge fg="#8a4b00" bg="#fdf1dc">Simulated</Badge>}
              />
              <div className="space-y-2.5 px-5 pb-5">
                {[
                  ["Available", 8, "#1f8a5b"],
                  ["En route", 6, "#e24b2f"],
                  ["At hospital", 4, "#68409e"],
                ].map(([label, count, color]) => (
                  <div key={label as string}>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--color-plum-600)]">{label}</span>
                      <span className="font-semibold tabular-nums text-[var(--color-plum)]">{count}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--color-lavender-soft)]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${(Number(count) / 18) * 100}%`, background: color as string }}
                      />
                    </div>
                  </div>
                ))}
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-[var(--color-canvas)] px-3 py-2 text-[10.5px] text-[var(--color-plum-600)]">
                  <BellRing className="size-3.5 shrink-0 text-[var(--color-orange)]" />
                  Every dispatch is confirmed by a human.
                </div>
              </div>
            </Card>
          </div>
        </div>

        {/* Readiness */}
        <Card id="readiness" className="scroll-mt-24 overflow-hidden">
          <CardHeader
            title="Hospital readiness"
            subtitle="What the city can take, right now"
            action={<Badge fg="#8a4b00" bg="#fdf1dc">Simulated capacity</Badge>}
          />
          <div>
            <div className="hidden grid-cols-[minmax(0,1.7fr)_minmax(0,0.7fr)_minmax(0,0.7fr)_minmax(0,0.7fr)_minmax(0,0.7fr)] gap-4 border-y border-[var(--color-hairline)] bg-[var(--color-canvas)] px-5 py-2.5 text-[9.5px] font-semibold uppercase tracking-[0.09em] text-[var(--color-plum-400)] md:grid">
              <span>Hospital</span>
              <span>Type</span>
              <span>ICU beds</span>
              <span>Readiness</span>
              <span className="text-right">Reported</span>
            </div>
            <ul className="divide-y divide-[var(--color-hairline)]">
              {HOSPITALS.map((h) => (
                <li
                  key={h.name}
                  className="px-5 py-4 md:grid md:grid-cols-[minmax(0,1.7fr)_minmax(0,0.7fr)_minmax(0,0.7fr)_minmax(0,0.7fr)_minmax(0,0.7fr)] md:items-center md:gap-4"
                >
                  <div className="flex items-start justify-between gap-3 md:block md:min-w-0">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--color-lavender-soft)] text-[var(--color-plum)]">
                        <Building2 className="size-4" strokeWidth={1.9} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-[var(--color-plum)]">{h.name}</p>
                        <p className="text-[10.5px] text-[var(--color-plum-400)]">{h.locality}</p>
                      </div>
                    </div>
                    <ReadinessPill readiness={h.readiness} className="md:hidden" />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 md:mt-0 md:contents">
                    <p className="text-[11.5px] text-[var(--color-plum-600)]">{h.type}</p>
                    <p className="flex items-center gap-1.5 text-[12px] font-medium tabular-nums text-[var(--color-plum-800)]">
                      <BedDouble className="size-3.5 text-[var(--color-plum-400)]" />
                      {h.icu}
                    </p>
                    <ReadinessPill readiness={h.readiness} className="hidden md:inline-flex" />
                    <p className="flex items-center gap-1.5 text-[10.5px] text-[var(--color-plum-400)] md:justify-end">
                      <Clock className="size-3" />
                      {h.updated}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <p className="border-t border-[var(--color-hairline)] px-5 py-3 text-[10.5px] leading-relaxed text-[var(--color-plum-400)]">
            Hospital names and locations are real (OpenStreetMap). Capacity, ICU counts and timestamps are simulated for
            this demonstration and labelled on every row.
          </p>
        </Card>

        {/* Roads + track + safety */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Card id="roads" className="scroll-mt-24">
            <CardHeader
              title="Road conditions"
              subtitle={live ? "Live incidents from TomTom" : "Illustrative reports"}
              action={
                live ? (
                  <Badge fg="#1f8a5b" bg="#e4f6ec" dot>
                    Live
                  </Badge>
                ) : (
                  <Badge fg="#8a4b00" bg="#fdf1dc">Snapshot</Badge>
                )
              }
            />
            <ul className="space-y-3 px-5 pb-5">
              {roadRows.map((h) => (
                <li key={h.id} className="flex items-start gap-3">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--color-orange-soft)] text-[var(--color-orange-deep)]">
                    <h.icon className="size-4" strokeWidth={2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-[var(--color-plum)]">{h.title}</p>
                    <p className="text-[11px] leading-snug text-[var(--color-plum-600)]">{h.where}</p>
                    <p className="mt-0.5 text-[10px] text-[var(--color-plum-400)]">{h.time}</p>
                  </div>
                  {h.severity && (
                    <span
                      className="rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.05em]"
                      style={{
                        color: h.severity === "high" ? "#c0392b" : "#8a4b00",
                        background: h.severity === "high" ? "#fdeae7" : "#fdf1dc",
                      }}
                    >
                      {h.severity}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Card>

          <Card id="track" className="scroll-mt-24 p-5">
            <span className="inline-flex items-center gap-2 rounded-full bg-[var(--color-lavender-soft)] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--color-plum)]">
              <HeartPulse className="size-3.5" /> Family access
            </span>
            <h2 className="mt-3 text-[22px] font-semibold leading-tight tracking-[-0.03em] text-[var(--color-plum)]">
              Track a loved one&apos;s case.
            </h2>
            <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--color-plum-600)]">
              The emergency desk shares a private link. It shows case status, receiving hospital and ETA — nothing more
              than the family needs.
            </p>
            <TrackCase />
            <p className="mt-3 flex items-start gap-2 text-[10.5px] leading-relaxed text-[var(--color-plum-400)]">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
              Tokens expire, can be revoked, and never expose clinical notes or patient identity.
            </p>
          </Card>

          <Card id="safety" className="scroll-mt-24">
            <CardHeader title="Safety & honesty" subtitle="How to read this page" />
            <ul className="space-y-3 px-5 pb-5">
              {SAFETY.map((s) => (
                <li key={s.title} className="flex items-start gap-3">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--color-lavender-soft)] text-[var(--color-plum)]">
                    <s.icon className="size-4" strokeWidth={1.9} />
                  </span>
                  <div>
                    <p className="text-[12px] font-semibold text-[var(--color-plum)]">{s.title}</p>
                    <p className="text-[11px] leading-snug text-[var(--color-plum-600)]">{s.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        {/* Provenance */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[var(--color-hairline)] bg-white px-4 py-3">
          <p className="flex items-center gap-2 text-[11px] text-[var(--color-plum-600)]">
            <MapPin className="size-3.5 text-[var(--color-orange)]" />
            Geography © OpenStreetMap contributors · Mumbaikars can reach 108 for help
          </p>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-[10.5px] text-[var(--color-plum-400)]">
              <Activity className="size-3.5" /> Live data refreshes every minute
            </span>
            <Link
              href="/login"
              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--color-plum)] hover:underline"
            >
              Staff sign-in <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 px-1 pb-4 text-[10.5px] text-[var(--color-plum-400)]">
          <p>Golden Hour · Mumbai emergency network · public read-only dashboard</p>
          <p>Demonstration snapshot · simulated capacity · not a clinical decision-support device</p>
        </footer>
      </div>
    </PublicShell>
  );
}
