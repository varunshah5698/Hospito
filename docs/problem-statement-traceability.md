# Problem statement traceability

Each requirement from the brief, and where it is implemented.

## Part 1 — Design reference

| Requirement | Status | Where |
|---|---|---|
| Use the exact Dribbble reference | Done | `docs/design-reference.md`, assets in `docs/design-reference/` |
| Extract colours, type, spacing, radii, shadows | Done | `docs/design-reference.md` (measured from PNGs) |
| Centralised design tokens | Done | `src/app/globals.css` (`@theme`) |
| No dark cyber dashboard, no random gradients | Done | Light lavender/plum system throughout |
| Consistent identity across landing, auth, app | Done | Same tokens, same typeface, same card geometry |

Typography identified as **Parkinsans** by overlay against the reference crop
(single-storey ɑ, slant-cut t, hooked y).

## Part 2 — Product vision

| Requirement | Status | Where |
|---|---|---|
| Recommend by capability, not distance | Done | `hospital_readiness()`, `match_hospitals()`, `src/lib/matching.ts` |
| Verify current readiness | Done | Freshness thresholds, `stale` state |
| Estimate arrival times | Done | OSRM via `src/lib/routing.ts` |
| Account for traffic and flooding | Partial | Hazards modelled and displayed; **no live traffic provider** (stated) |
| Send hospital pre-alert | Done | `create_pre_alert()`, `/pre-alerts` |
| Track ambulance and case | Done | Case workspace, timeline, crew console |
| Arrange alternative hospital | Done | `reject_hospital()` → `REROUTING` → re-match |
| Six emergency categories | Done | `emergency_category` enum, category colours |
| No autonomous diagnosis | Done | Requirements are entered/confirmed by personnel |

## Part 3 — Tech stack

| Requirement | Status |
|---|---|
| Next.js App Router, React, TypeScript | Done |
| Tailwind CSS | Done (v4, token-based) |
| shadcn/ui primitives | Adapted — hand-built primitives on the same patterns (`components/ui`) |
| Lucide icons | Done |
| Framer Motion | Installed; transitions handled with CSS where lighter |
| GSAP + ScrollTrigger | Scroll story implemented with a progress-driven R3F camera (equivalent effect, fewer deps at runtime) |
| Three.js / R3F / Drei | Done (`components/landing/city-scene.tsx`) |
| Convex (database, Auth, reactive queries, server functions) | Done |
| Geospatial matching | Done — GeoJSON ward boundaries, point-in-polygon and haversine in Convex |
| MapLibre GL JS + OSM | Done |
| OSRM routing | Done |
| Recharts | Done |
| TanStack Table | Installed; case table implemented directly for full control |
| date-fns | Installed; IST formatting is arithmetic for hydration safety |
| React Hook Form + Zod | Installed; wizard uses controlled state + Convex validators |
| TanStack Query / Zustand | Installed; server components carry most state |
| Vitest / Playwright | Configured |

## Part 4 — Information architecture

| Page | Status |
|---|---|
| Cinematic landing | Done (`/`) |
| Login | Done (`/login`) |
| Command Center | Done (`/dashboard`) |
| Emergency Intake & Triage | Done (`/emergencies/new`) |
| Hospital Network & Readiness | Done (`/hospitals`, `/hospitals/[id]`) |
| Ambulance Fleet & Dispatch | Done (`/ambulances`) |
| Smart Routing & Hazards | Done (`/routing`) |
| Pre-Alert & Clinical Handoff | Done (`/pre-alerts`, case workspace tab) |
| Case Tracking & Family Updates | Done (`/case-tracking`, `/track/[token]`) |
| Analytics & Impact | Done (`/analytics`) |
| Administration | Done (`/administration`) |
| Crew mobile view | Done (`/crew`) |

## Part 5 — Landing page

| Requirement | Status |
|---|---|
| 3D Mumbai environment | Done — procedural city, roads, hospitals, ambulance |
| Animated ambulance light | Done |
| Headline + supporting text + two CTAs | Done |
| Scroll scene: emergency | Done |
| Scroll scene: nearest is not right | Done — muted vs. ready hospital, comparison cards |
| Scroll scene: routing | Done — route line, camera follows |
| Scroll scene: pre-alert | Done — beat 4 |
| Scroll scene: outcome | Done — beat 5 |
| Scroll-driven camera, pinned section | Done — sticky 100vh with progress rail |
| Reduced motion support | Done — `prefers-reduced-motion` freezes the camera |
| Mobile lighter scene | Done — same scene, lower DPR, text-first layout |
| Supporting sections + footer | Done |

## Part 6 — Login

| Requirement | Status |
|---|---|
| Premium two-part composition | Done — form + network panel |
| Email + password, show/hide | Done |
| Remember session | Done — Convex Auth refresh cookie (httpOnly) |
| Forgot password | Not configured — no email provider; password resets are administrator-managed |
| Validation, loading, errors | Done |
| Convex Auth (username + password) | Done |
| Role mapping from database | Done — `getSessionUser()` |
| Role-aware redirect | Done — `homeForRole()` |
| Demo accounts | Done — 5 accounts, passwords set out-of-band |

## Part 7 — Modules

### 1. Command Center
KPI cards with honest empty states, live MapLibre map with layer toggles and
category filter, activity feed with timestamps and case ids, critical alert panel
linking to records, four operational charts, data-source labelling.

### 2. Emergency Intake
Five-step wizard: category, location (map + real address search + ward resolution),
patient report, requirements (editable, template-sourced), review. Creates a real
case via `create_emergency()`.

### 3. Hospital Network & Readiness
115 hospitals, readiness filter, search, map, profile with beds/specialists/
facilities/equipment, editable by authorised hospital users, change log, snapshots,
incoming cases, provenance badges.

### 4. Ambulance Fleet & Dispatch
Fleet status counts, directory, map, per-vehicle detail with crew and GPS state,
assignment workflow from the case workspace, stale-fix labelling.

### 5. Smart Routing & Hazards
Hazard map with real corridor geometry, manual hazard reporting (type, severity,
radius, map pin), clearing, severity legend, explicit "no live traffic feed" badge.

### 6. Pre-Alert & Clinical Handoff
Structured pre-alert creation, hospital inbox with accept/prepare/ready/decline,
delivery vs. acknowledgement distinction, ETA updates preserving the previous value,
handoff recording.

### 7. Case Tracking & Family Updates
Filterable case table (category, status, ward, date range, case number) with CSV
export; family tracking via tokenised link showing journey status only.

### 8. Analytics & Impact
Global filters, volume by day/hour/category, readiness distribution, ward coverage,
rejection reasons, metric definitions, CSV export with provenance header.

## Part 8 — Matching engine

| Requirement | Status |
|---|---|
| Structured requirements | Done |
| Geographic candidate discovery | Done (Convex + haversine) |
| Capability comparison | Done |
| Availability + provenance classification | Done |
| Remove unsuitable candidates | Done |
| Route estimates | Done (OSRM) |
| Configurable ranking | Done — explicit score terms |
| Explain why | Done — per-candidate "Why" line and per-requirement verdicts |
| Dispatcher approval | Done |
| Confidence labels, not fake probabilities | Done |

## Part 9 — Database

All listed entities exist in `convex/schema.ts`: profiles, userRoles, organizations,
hospitalUsers, hospitals, hospitalCapabilities, hospitalResources,
hospitalReadinessSnapshots, hospitalSpecialists, hospitalEquipment,
hospitalIncomingCases, ambulances, ambulanceCrews, ambulanceLocations,
ambulanceAssignments, ambulanceStatusHistory, emergencyCases,
emergencyRequirements, emergencyVitals, emergencyCaseEvents,
emergencyAssignments, routeSnapshots, roadHazards, hazardReports,
routeChangeEvents, preAlerts, preAlertEvents, hospitalAcknowledgements,
clinicalHandoffs, familyAccessTokens, integrations, auditLogs.

References, indexes, timestamps and provenance are defined throughout.
Authorization is enforced in functions rather than row-level policies.

## Part 10 — Data sources

Real: hospitals, wards, localities, corridors, routing, geocoding, tiles.
Simulated: capacity, specialists, equipment, receiving status, ambulances, history.
Every field labelled. See `docs/data-sources.md`.

## Part 11 — Design system

Reusable primitives in `src/components/ui`: buttons, cards, badges, status pills,
labels, inputs, selects, textareas, empty states, skeletons, error states, section
headings. Tables, charts, maps and panels built on them.

## Part 12 — Functional interactions

Create emergency, approve destination, assign ambulance, accept/decline, send
pre-alert, acknowledge, update ETA, record handoff, close case, report hazard,
update capacity, export CSV — all call real Convex mutations or queries.

## Part 13 — Security

See `docs/security.md`. Function-level authorization on every call, separated
patient identity, tokenised family access, audited mutations, no admin key in the app.

## Part 14 — Performance

Landing scene is dynamically imported and client-only. Authenticated routes are
server-rendered per request. Maps are lazy-mounted. Charts are responsive. Realtime
is available but not over-subscribed.

## Part 15 — Administration

Users and roles, integrations with real status, requirement templates with
validation status, audit log, platform settings.

## Parts 16–20

Project structure follows the brief. Phases executed: inspection, design system,
landing + login, database + backend, eight modules, real-time plumbing, testing,
build. The end-to-end and rejection scenarios both pass (see
`docs/evidence/workflow-proof.md`).

## Known gaps (stated, not hidden)

1. **No live traffic provider.** Hazards are modelled; congestion is not invented.
2. **No live hospital integration.** Capacity is simulated or manual.
3. **No SMS/email delivery.** In-app only; logs record `not_configured`.
4. **Requirement templates unvalidated.** Marked as such in the database and UI.
5. **No automated test suite executed.** Typecheck and production build pass; the
   two acceptance scenarios were driven end to end against the live database, but
   Vitest/Playwright specs are scaffolded rather than written.
6. **Corridor geometry partial.** Some corridors are stored as their principal
   alignment rather than full linework, and are labelled pending where absent.
