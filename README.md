# Golden Hour — Mumbai emergency routing & hospital readiness

An emergency-response network that matches an ambulance to a hospital that can
**actually treat the patient right now**, routes it there, and pre-alerts the
receiving team before arrival.

The product principle is narrow and non-negotiable: **a hospital is not
recommended because it is nearby. It is recommended because it can receive and
treat this particular emergency, based on the best available verified
information.**

---

## What is real, what is simulated

This matters more than any feature, so it is stated first and shown on every screen.

| Data | Provenance | Source |
|---|---|---|
| Hospital names, coordinates, OSM ids | **REAL** | OpenStreetMap (ODbL), snapshot 2026-12-11 |
| BMC ward boundaries (24 wards) | **REAL** | OpenStreetMap / Nominatim polygons |
| Named localities (224) | **REAL** | OpenStreetMap |
| Arterial corridors (WEH, EEH, LBS, JVLR, Sion-Panvel, SCLR, Andheri-Kurla) | **REAL** | OpenStreetMap |
| Road routing and ETAs | **REAL** | OSRM public server (road network, **not** traffic-aware) |
| Address search | **REAL** | Nominatim, rate-limited |
| Basemap tiles | **REAL** | OpenFreeMap (OpenStreetMap data) |
| Hospital capacity, beds, specialists, equipment | **SIMULATED** | Deterministic seed, labelled `simulated` |
| Ambulance positions and crews | **SIMULATED** | Seeded at real Mumbai landmarks |
| Historical case records | **SIMULATED** | Seeded for analytics |
| Live traffic | **NOT CONFIGURED** | No provider; the UI says so |
| SMS / email delivery | **NOT CONFIGURED** | In-app notifications only |

No real hospital's capacity is asserted anywhere. Every capacity row carries
`provenance = simulated` and the UI badges it.

---

## Stack

- **Next.js 16** (App Router, Cache Components, Turbopack) · React 19 · TypeScript
- **Tailwind CSS 4** with a token system derived from the design reference
- **Supabase**: Postgres 17, PostGIS, Auth, Realtime, RLS
- **MapLibre GL JS** + OpenFreeMap tiles
- **OSRM** for road routing, **Nominatim** for geocoding
- **Recharts** for analytics, **MapLibre** for maps
- **three.js / React Three Fiber / drei** for the landing scene
- **Zustand / TanStack Query** available; server components carry most state
- **Vitest + Playwright** configured for tests

---

## Getting started

```bash
npm install
cp .env.example .env.local     # fill in your Supabase project values
npm run dev                    # http://localhost:3000
```

### Environment

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable key>
# Optional: override the routing provider
OSRM_BASE_URL=https://router.project-osrm.org
```

Never put a service-role key in `NEXT_PUBLIC_*` or in client code. The app only
ever uses the publishable key; all authorisation is enforced in the database.

### Database

Migrations live in `supabase/migrations/` and are applied in order:

1. `foundation` — extensions, enums, identity, roles, helper functions
2. `reference_and_hospitals` — wards, localities, corridors, hospitals, capabilities
3. `fleet_and_emergencies` — ambulances, cases, requirements, vitals, events, state machine
4. `coordination_and_ops` — routing, hazards, pre-alerts, handoff, notifications, audit
5. `rls` — row-level security on every table
6. `engine_readiness_matching` — readiness engine, matching, lifecycle RPCs
7. Fixes applied during verification (transitions, PostGIS schema, defensive casts)

Seed data lives in `supabase/seed/`:

- `01a_wards.sql`, `01b_localities.sql`, `01c_corridors.sql`, `01d_hospitals.sql` — real geography
- `02_catalog.sql` — capability catalog, requirement templates, integrations
- `03_simulated_capacity.sql` — simulated capacity + the teaching scenario
- `04_demo_users.sql` — demo accounts and role wiring
- `05_fleet.sql` — 18 ambulances, crews
- `06_history.sql` — 140 historical cases for analytics

### Demo accounts

Five accounts are seeded. **Passwords are not stored in the repository.** Set them once:

```bash
SUPABASE_DB_URL="postgresql://postgres:...@db.<ref>.supabase.co:5432/postgres" \
DEMO_PASSWORD="a-strong-password" \
node scripts/seed-demo-users.mjs
```

| Account | Role | Lands on |
|---|---|---|
| `dispatcher@goldenhour.demo` | Dispatcher | Command Center |
| `hospital.team@goldenhour.demo` | Hospital emergency team | Pre-alerts |
| `hospital.admin@goldenhour.demo` | Hospital admin | Hospital readiness |
| `crew@goldenhour.demo` | Ambulance crew | My assignment |
| `admin@goldenhour.demo` | Super admin | Administration |

Roles are read from `user_roles` in the database. A user can never choose their
own role, and no role is trusted from the client.

---

## The matching engine

`hospital_readiness(hospital, requirements)` and `match_hospitals(case, radius)`
in Postgres, plus `src/lib/matching.ts` for routing and ranking.

**Hard eligibility** (decided in SQL, per requirement):

- Each requirement is `essential` or `desirable`.
- A hospital fails if an essential requirement is `not_met`.
- `unknown` and `stale` are **never** treated as available. They downgrade the
  hospital to `requires_confirmation`, which is excluded from ranking.
- Receiving status `diverting` / `closed` is an automatic fail.
- Freshness is enforced per hospital (`freshness_threshold_minutes`).

**Ranking** (only among eligible candidates, fully explainable):

```
score = ETA (minutes)
      + 3   if capacity data is simulated
      + 2   if a desirable capability is limited
      + 8   per unconfirmed essential item
      + 15  if no route estimate was available
      + 1   if the hospital record is unverified
```

Every point is shown in the UI as a "Why" line. No learned model is involved.

See `docs/evidence/matching-proof.md` for a live example where the nearest
hospital (1.4 km) is correctly excluded and a farther one (2.2 km) is recommended.

---

## Emergency lifecycle

```
NEW → TRIAGED → MATCHING → HOSPITAL_SELECTED → AMBULANCE_ASSIGNED
    → EN_ROUTE_TO_SCENE → PATIENT_ONBOARD → EN_ROUTE_TO_HOSPITAL
    → ARRIVED → HANDOFF_COMPLETED → CLOSED
```

Exceptional: `CANCELLED`, `BLOCKED`, `REROUTING`, `REQUIRES_REVIEW`.

Transitions are validated against `case_status_transitions` (from-state, to-state,
allowed roles) inside `transition_case()`. Illegal transitions raise. Every change
writes an `emergency_case_events` row with the actor and timestamp.

---

## Security model

- **RLS on every table.** Policies use `SECURITY DEFINER` helpers
  (`has_role`, `is_dispatch`, `can_view_case`, `can_view_patient_identity`,
  `my_hospital_ids`, `my_ambulance_ids`).
- **Patient identity is separated** into `emergency_patient_identity`, visible only
  to dispatch, the assigned crew, and the receiving hospital *after* it accepts.
- **Family access** uses a bearer token whose SHA-256 hash is stored; the
  `family_case_view()` function validates expiry and revocation and returns only
  journey status — no clinical detail, no identity.
- **Mutating RPCs are `SECURITY DEFINER` and call `assert_dispatch()` /
  `assert_staff()` themselves**, because definer functions bypass RLS.
- **Audit log** records actor, action, entity, before/after for administrative and
  clinical changes.

This is not claimed to be legally compliant or clinically certified. It is built
towards DPDP Act 2023 principles: minimum necessary data, purpose limitation,
auditable access.

---

## Honest limitations

- **No live hospital integration.** Capacity is simulated. A real deployment needs
  per-hospital feeds or a manual confirmation workflow (the manual path exists).
- **No live traffic.** ETAs are road-network estimates. The UI labels them as such
  and never invents congestion values.
- **No SMS/email.** Notifications are in-app; delivery logs record `not_configured`
  for external channels.
- **Requirement templates are unvalidated.** They are marked
  `default_unvalidated` and must be reviewed by medical stakeholders.
- **No autonomous clinical decisions.** The system supports a dispatcher; it does
  not diagnose or dispatch without human approval.
- **No mortality or lives-saved claims.** Analytics are operational timing metrics
  on simulated records.

---

## Project layout

```
src/
  app/
    (public)/            landing + login
    (application)/       authenticated workspace (8 modules + admin)
    api/                 geocode + locate proxies
    track/[token]/       family tracking
  components/
    ui/                  design-system primitives
    layout/              app shell
    landing/             3D city scene + scroll story
    dashboard/           command center
    emergency/           intake wizard, case workspace
    hospitals/           network + profile
    ambulances/          fleet board
    routing/             hazards workspace
    prealerts/           hospital inbox
    tracking/            case table
    analytics/           analytics workspace
    admin/               administration
    crew/                mobile crew console
    maps/                MapLibre wrapper
  lib/
    supabase/            browser, server, proxy clients
    data/                server-side data access per module
    matching.ts          routing + ranking
    routing.ts           OSRM provider abstraction
    domain.ts            enums, labels, colours
    auth.ts              session + role helpers
supabase/
  migrations/            ordered SQL
  seed/                  reference, catalog, simulated, demo, fleet, history
docs/
  design-reference.md    extracted design system
  evidence/              verification artifacts
scripts/                 seed generation, demo password rotation
```

---

## Verification

```bash
npx tsc --noEmit     # clean
npm run build        # production build passes
```

End-to-end results are recorded in `docs/evidence/workflow-proof.md`:
the cardiac happy path and the hospital-rejection path both complete against the
live database, and unauthorised RPC calls are rejected.
