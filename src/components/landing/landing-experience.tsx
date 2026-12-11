"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowRight, Ambulance, Bell, Building2, Check, Clock, MapPin, Route, Siren, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

const CityScene = dynamic(() => import("@/components/landing/city-scene").then((m) => m.CityScene), {
  ssr: false,
  loading: () => <div className="absolute inset-0 bg-[var(--color-lavender)]" />,
});

const BEATS = [
  {
    id: "hero",
    eyebrow: "Mumbai emergency network",
    headline: "The right hospital. The fastest way.",
    body: "An intelligent emergency-response network that connects ambulances, hospitals and medical teams when every second matters.",
    icon: Siren,
  },
  {
    id: "emergency",
    eyebrow: "01 · The emergency",
    headline: "A call becomes a case in seconds.",
    body: "Location, category and reported condition are captured once, then every downstream step reads the same record. No re-keying, no radio relay.",
    icon: MapPin,
  },
  {
    id: "nearest",
    eyebrow: "02 · Nearest is not always right",
    headline: "The closest hospital can be the wrong one.",
    body: "A hospital three kilometres away with no ICU bed and no cardiologist cannot take a cardiac patient. The network checks what each hospital can actually do, right now.",
    icon: TriangleAlert,
  },
  {
    id: "routing",
    eyebrow: "03 · Intelligence-driven routing",
    headline: "Routes that account for the city.",
    body: "Road-network ETAs, reported waterlogging and closures are weighed together. When a route becomes unusable, alternatives are recalculated and a human confirms the change.",
    icon: Route,
  },
  {
    id: "prealert",
    eyebrow: "04 · Pre-alert",
    headline: "The hospital starts preparing before arrival.",
    body: "A structured pre-alert reaches the receiving team with the clinical summary, required facilities and a live ETA. Their acknowledgement is recorded, not assumed.",
    icon: Bell,
  },
  {
    id: "outcome",
    eyebrow: "05 · The outcome",
    headline: "Every minute deserves a better decision.",
    body: "Ambulance → intelligent routing → ready hospital → pre-alert → coordinated handoff. One record, one timeline, no gaps.",
    icon: Check,
  },
];

export function LandingExperience() {
  const [progress, setProgress] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const storyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);

    function onScroll() {
      const el = storyRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = el.offsetHeight - window.innerHeight;
      const scrolled = Math.min(Math.max(-rect.top, 0), total);
      setProgress(total > 0 ? scrolled / total : 0);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener("scroll", onScroll);
      mq.removeEventListener("change", onChange);
    };
  }, []);

  const activeBeat = Math.min(BEATS.length - 1, Math.floor(progress * BEATS.length + 0.15));

  return (
    <div className="bg-[var(--color-canvas)]">
      {/* Nav */}
      <header className="fixed inset-x-0 top-0 z-50 px-4 pt-4">
        <nav className="mx-auto flex max-w-6xl items-center gap-3 rounded-full border border-[var(--color-hairline)] bg-white/90 px-4 py-2.5 shadow-[var(--shadow-card)] backdrop-blur-md">
          <Link href="/" className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-xl bg-[var(--color-plum)] text-white">
              <Siren className="size-4" strokeWidth={2.2} />
            </span>
            <span className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--color-plum)]">Golden Hour</span>
          </Link>
          <div className="ml-4 hidden items-center gap-5 md:flex">
            {[
              ["How it works", "#how"],
              ["Hospital network", "#network"],
              ["Routing", "#routing"],
              ["Safety", "#safety"],
            ].map(([label, href]) => (
              <a key={href} href={href} className="text-[13px] font-medium text-[var(--color-plum-600)] hover:text-[var(--color-plum)]">
                {label}
              </a>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/login"
              className="hidden h-9 items-center rounded-full px-4 text-[13px] font-medium text-[var(--color-plum)] hover:bg-[var(--color-lavender-soft)] sm:inline-flex"
            >
              Sign in
            </Link>
            <Link
              href="/login"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--color-plum)] px-4 text-[13px] font-semibold text-white hover:bg-[var(--color-plum-800)]"
            >
              Access command center <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </nav>
      </header>

      {/* Sticky 3D story */}
      <section ref={storyRef} className="relative" style={{ height: `${BEATS.length * 90}vh` }}>
        <div className="sticky top-0 h-screen overflow-hidden bg-[var(--color-lavender)]">
          <div className="absolute inset-0">
            <CityScene progress={progress} reducedMotion={reducedMotion} />
          </div>
          {/* Soft wash so text stays readable over the scene */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[var(--color-lavender)]/95 via-[var(--color-lavender)]/55 to-transparent md:from-[var(--color-lavender)]/85 md:via-transparent" />

          <div className="relative flex h-full items-center px-5 md:px-10">
            <div className="max-w-xl">
              {BEATS.map((b, i) => {
                const Icon = b.icon;
                const isActive = i === activeBeat;
                return (
                  <div
                    key={b.id}
                    className={cn(
                      "transition-all duration-500",
                      isActive ? "pointer-events-auto opacity-100" : "pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 opacity-0",
                    )}
                  >
                    <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/70 px-3 py-1.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-plum)] backdrop-blur-sm">
                      <Icon className="size-3.5" /> {b.eyebrow}
                    </p>
                    <h1
                      className={cn(
                        "text-[var(--color-plum)]",
                        i === 0 ? "text-display" : "text-[clamp(28px,4.2vw,52px)] font-semibold leading-[1.04] tracking-[-0.03em]",
                      )}
                    >
                      {b.headline}
                    </h1>
                    <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-[var(--color-plum-800)] md:text-[16px]">
                      {b.body}
                    </p>

                    {i === 0 && (
                      <div className="mt-7 flex flex-wrap gap-2.5">
                        <a
                          href="#how"
                          className="inline-flex h-12 items-center gap-2 rounded-full bg-[var(--color-plum)] px-6 text-[14px] font-semibold text-white hover:bg-[var(--color-plum-800)]"
                        >
                          Explore the platform <ArrowRight className="size-4" />
                        </a>
                        <Link
                          href="/login"
                          className="inline-flex h-12 items-center gap-2 rounded-full border border-[var(--color-plum)]/25 bg-white/80 px-6 text-[14px] font-semibold text-[var(--color-plum)] backdrop-blur-sm hover:bg-white"
                        >
                          Access command center
                        </Link>
                      </div>
                    )}

                    {i === 2 && (
                      <div className="mt-6 grid max-w-md gap-2 sm:grid-cols-2">
                        <div className="rounded-2xl border border-[var(--color-plum)]/15 bg-white/80 p-3 backdrop-blur-sm">
                          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--color-plum-400)]">Nearest hospital</p>
                          <p className="mt-0.5 text-[13px] font-semibold text-[var(--color-plum)]">1.4 km · 2 min</p>
                          <p className="mt-1 text-[11px] text-[var(--color-unavailable)]">No ICU bed · no cardiologist</p>
                        </div>
                        <div className="rounded-2xl border border-[var(--color-ready)]/35 bg-white/90 p-3 backdrop-blur-sm">
                          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--color-plum-400)]">Best suitable</p>
                          <p className="mt-0.5 text-[13px] font-semibold text-[var(--color-plum)]">2.2 km · 3 min</p>
                          <p className="mt-1 text-[11px] text-[var(--color-ready)]">ICU + cardiologist confirmed</p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Progress rail */}
          <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-1.5">
            {BEATS.map((b, i) => (
              <span
                key={b.id}
                className={cn(
                  "h-1 rounded-full transition-all",
                  i === activeBeat ? "w-8 bg-[var(--color-plum)]" : "w-2 bg-[var(--color-plum)]/25",
                )}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section id="how" className="mx-auto max-w-6xl px-5 py-20 md:py-28">
        <p className="text-[12px] font-semibold uppercase tracking-[0.09em] text-[var(--color-orange)]">What the platform does</p>
        <h2 className="mt-2 max-w-2xl text-h1 text-[var(--color-plum)]">
          Six decisions, made in the right order.
        </h2>
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { icon: Siren, title: "Capture once", body: "One structured case record carries location, category and confirmed requirements through every step." },
            { icon: Building2, title: "Check capability, not distance", body: "Each hospital is assessed against this patient's requirements, using the freshest available report." },
            { icon: Ambulance, title: "Assign the right vehicle", body: "Vehicle category, crew and current status decide who responds, not just who is closest." },
            { icon: Route, title: "Route with the city in mind", body: "Road-network ETAs plus reported hazards. Uncertain data is labelled, never smoothed over." },
            { icon: Bell, title: "Pre-alert the receiving team", body: "The hospital sees the case, the required facilities and the ETA before the ambulance arrives." },
            { icon: Clock, title: "Keep one timeline", body: "Every action is timestamped and attributed, so the handoff has no gaps and no disputes." },
          ].map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.title} className="rounded-[var(--radius-card)] border border-[var(--color-hairline)] bg-white p-5 shadow-[var(--shadow-card)]">
                <span className="grid size-10 place-items-center rounded-[var(--radius-tile)] bg-[var(--color-lavender-soft)] text-[var(--color-plum)]">
                  <Icon className="size-5" />
                </span>
                <p className="mt-3 text-[15px] font-semibold text-[var(--color-plum)]">{c.title}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--color-plum-600)]">{c.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Network */}
      <section id="network" className="bg-[var(--color-orange)] px-5 py-20 md:py-28">
        <div className="mx-auto max-w-6xl">
          <p className="text-[12px] font-semibold uppercase tracking-[0.09em] text-white/70">The network</p>
          <h2 className="mt-2 max-w-3xl text-h1 text-white">
            Real Mumbai hospitals. Honest data about what they can do.
          </h2>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-white/85">
            115 hospitals across 24 BMC wards, with names and coordinates from OpenStreetMap. Capacity data in this
            demonstration is simulated and labelled on every screen — never presented as a live hospital integration.
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["115", "hospitals in the network"],
              ["24", "BMC wards with real boundaries"],
              ["18", "ambulances in the demo fleet"],
              ["6", "emergency categories"],
            ].map(([n, label]) => (
              <div key={label} className="rounded-[var(--radius-card)] bg-white/12 p-5 backdrop-blur-sm">
                <p className="text-[40px] font-semibold leading-none tracking-[-0.03em] text-white tnum">{n}</p>
                <p className="mt-1.5 text-[12.5px] text-white/80">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Routing honesty */}
      <section id="routing" className="mx-auto max-w-6xl px-5 py-20 md:py-28">
        <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.09em] text-[var(--color-orange)]">Routing intelligence</p>
            <h2 className="mt-2 text-h1 text-[var(--color-plum)]">What we know, and what we don&apos;t.</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[var(--color-plum-600)]">
              ETAs come from the OSRM road network. That is real routing, but it is not live traffic. No traffic
              provider is configured, so the product says so instead of inventing congestion numbers.
            </p>
            <ul className="mt-5 space-y-2">
              {[
                ["Real", "Road geometry, hospital locations, ward boundaries, address search"],
                ["Simulated", "Hospital capacity, specialist rosters, ambulance positions"],
                ["Not configured", "Live traffic, SMS/email delivery, hospital system integration"],
              ].map(([k, v]) => (
                <li key={k} className="flex gap-3">
                  <span className="mt-0.5 shrink-0 rounded-full bg-[var(--color-lavender-soft)] px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--color-plum)]">
                    {k}
                  </span>
                  <span className="text-[13px] leading-relaxed text-[var(--color-plum-800)]">{v}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-[var(--radius-card)] border border-[var(--color-hairline)] bg-white p-5 shadow-[var(--shadow-card)]">
            <p className="text-[12.5px] font-semibold text-[var(--color-plum)]">Route decision, explained</p>
            <div className="mt-3 space-y-2">
              {[
                { label: "Fastest route", value: "14 min", note: "Via Western Express Highway", ok: true },
                { label: "Alternative", value: "17 min", note: "Avoids reported waterlogging at Hindmata", ok: true },
                { label: "Blocked", value: "—", note: "Road closure reported 12 min ago", ok: false },
              ].map((r) => (
                <div key={r.label} className="flex items-center justify-between gap-3 rounded-xl bg-[var(--color-canvas)] px-3 py-2">
                  <div>
                    <p className="text-[12px] font-medium text-[var(--color-plum)]">{r.label}</p>
                    <p className="text-[10.5px] text-[var(--color-plum-400)]">{r.note}</p>
                  </div>
                  <span className={cn("text-[13px] font-semibold tnum", r.ok ? "text-[var(--color-plum)]" : "text-[var(--color-unavailable)] line-through")}>
                    {r.value}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[10.5px] leading-relaxed text-[var(--color-plum-400)]">
              Illustrative of the decision model. In the product, every number is computed from the live case record.
            </p>
          </div>
        </div>
      </section>

      {/* Safety */}
      <section id="safety" className="bg-[var(--color-lavender)] px-5 py-20 md:py-28">
        <div className="mx-auto max-w-6xl">
          <p className="text-[12px] font-semibold uppercase tracking-[0.09em] text-[var(--color-plum)]/60">Safety &amp; governance</p>
          <h2 className="mt-2 max-w-3xl text-h1 text-[var(--color-plum)]">
            The system supports decisions. It does not make them.
          </h2>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["No autonomous diagnosis", "Clinical categories and requirements are entered or confirmed by authorised personnel."],
              ["Unknown is not available", "A hospital with unreported capacity is never ranked as suitable."],
              ["Human approval", "A dispatcher approves the destination and any significant route change."],
              ["Minimum necessary data", "Patient identity is separated and visible only to those with an operational reason."],
              ["Database-side permissions", "Row-level security and audited functions enforce access, not frontend guards."],
              ["Honest provenance", "Every capacity value carries a REAL / SIMULATED / MANUAL / UNKNOWN label."],
            ].map(([t, d]) => (
              <div key={t} className="rounded-[var(--radius-card)] bg-white/75 p-5 backdrop-blur-sm">
                <p className="text-[14px] font-semibold text-[var(--color-plum)]">{t}</p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--color-plum-700,var(--color-plum-600))]">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-5 py-20 md:py-28">
        <div className="rounded-[32px] bg-[var(--color-plum)] px-6 py-14 text-center md:px-14">
          <h2 className="mx-auto max-w-2xl text-[clamp(28px,4vw,46px)] font-semibold leading-[1.06] tracking-[-0.03em] text-white">
            Every minute deserves a better decision.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-[14px] leading-relaxed text-white/75">
            Enter the emergency network and see the full workflow: intake, matching, dispatch, pre-alert and handoff.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-white px-7 text-[14px] font-semibold text-[var(--color-plum)] hover:bg-[var(--color-lavender-soft)]"
          >
            Enter the emergency network <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      <footer className="border-t border-[var(--color-hairline)] px-5 py-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-lg bg-[var(--color-plum)] text-white">
              <Siren className="size-3.5" strokeWidth={2.2} />
            </span>
            <span className="text-[13px] font-semibold text-[var(--color-plum)]">Golden Hour · Mumbai</span>
          </div>
          <p className="text-[11px] text-[var(--color-plum-400)]">
            Basemap and hospital locations © OpenStreetMap contributors (ODbL). Capacity data simulated for
            demonstration. Not a clinical decision-support device.
          </p>
        </div>
      </footer>
    </div>
  );
}
