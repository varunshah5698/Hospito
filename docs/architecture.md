# Architecture

## Shape

A single Next.js 16 application (App Router) over a Supabase Postgres database.
There is no separate backend service: the database is the source of truth and
every mutation goes through a `SECURITY DEFINER` function that performs its own
authorisation. Server Components read through a thin data-access layer; Client
Components call RPCs directly with the user's session.

```
Browser ──► Next.js (RSC + client components)
              │
              ├─ lib/data/*        server-side reads (RLS applies)
              ├─ lib/matching.ts   routing + ranking (server)
              │
              └─ supabase-js ──► Postgres (RLS + SECURITY DEFINER RPCs)
                                   │
                                   ├─ PostGIS   geography, ward polygons
                                   └─ Realtime  case/ambulance/pre-alert streams
```

## Why the database owns the rules

Three reasons, in order of importance:

1. **Medical safety.** "Unknown capacity is not available" must hold no matter
   which client calls. A frontend guard can be bypassed; a `NOT NULL` policy and a
   readiness function cannot.
2. **Multiple roles, one record.** Dispatch, hospital staff and crews read the same
   case through different lenses. RLS expresses that once.
3. **Auditability.** State transitions and readiness changes are validated and
   logged in the same transaction that changes them.

## Layers

### Database (authoritative)

| Concern | Where |
|---|---|
| Identity & roles | `profiles`, `user_roles`, `has_role()`, `is_dispatch()` |
| Reference geography | `wards`, `localities`, `road_corridors` (PostGIS) |
| Hospital intelligence | `hospitals`, `hospital_capabilities/resources/specialists/equipment`, `hospital_readiness()` |
| Matching | `match_hospitals()` |
| Case lifecycle | `emergency_cases`, `case_status_transitions`, `transition_case()` |
| Coordination | `pre_alerts`, `ack_pre_alert()`, `clinical_handoffs`, `record_handoff()` |
| Access control | RLS policies + `can_view_case()`, `can_view_patient_identity()` |
| Audit | `audit_logs`, `hospital_update_log`, `emergency_case_events` |

### Server data access (`src/lib/data/*`)

One module per product area. Each function reads through the request-scoped
Supabase client so RLS is applied as the signed-in user. No service-role key is
used anywhere in the running application.

### Intelligence (`src/lib/matching.ts`, `src/lib/routing.ts`)

- `routing.ts` is a provider abstraction over OSRM. It returns `trafficAware:
  false` and a `degraded` flag rather than pretending.
- `matching.ts` calls `match_hospitals()` for hard eligibility, then adds routed
  ETAs and the transparent score. It never overrides the database's eligibility
  decision.

### Presentation (`src/components/*`)

Design-system primitives in `components/ui`, one folder per module. The landing
scene is isolated in `components/landing` and dynamically imported so it never
enters the authenticated bundle.

## Data flow: creating an emergency

1. Wizard collects category, location, patient report, requirements.
2. `POST /api/locate` resolves the BMC ward and nearest locality (PostGIS).
3. `create_emergency(payload)` inserts the case, copies the category template
   requirements, writes the first event, and notifies dispatch.
4. The case page calls `match_hospitals()` then `route()` per candidate.
5. Dispatcher approves → `approve_destination()` writes the assignment, sets the
   destination, creates the incoming-case row, and transitions the case.
6. Ambulance assignment → `assign_ambulance()`; crew accepts → `respond_assignment()`.
7. `create_pre_alert()` → hospital sees it in the inbox → `ack_pre_alert()`.
8. `record_handoff()` → `transition_case('HANDOFF_COMPLETED')` → `CLOSED`.

Every step is a separate transaction with its own audit row, so a failure never
leaves a half-applied state.

## Caching and rendering

- Cache Components is enabled. Authenticated screens opt out with
  `export const instant = false` because they are per-request and blocking is
  correct for them.
- The public landing page is static; only the 3D scene is client-side.
- Time formatting is arithmetic (IST) rather than locale-based so server and
  client render identical strings.

## Failure behaviour

| Failure | Behaviour |
|---|---|
| OSRM unreachable | `route()` returns `degraded: true`; matching falls back to a straight-line estimate labelled as an estimate |
| Basemap tiles fail | Map shows a banner; markers and routes still render |
| Hospital capacity stale | Readiness returns `stale`; hospital is excluded from ranking |
| Hospital declines | Case → `REROUTING`, destination cleared, re-match offered |
| Crew offline | Status changes queue client-side and are labelled as queued |
| Unauthorised RPC | Postgres raises `42501`; the UI surfaces the message |

## Deliberate non-goals

- No autonomous diagnosis or dispatch.
- No machine-learned ranking (unexplainable medical decisions).
- No claim of live hospital or traffic integration where none exists.
