# Security and privacy

Patient data is sensitive. This document states what is enforced, where, and what
is explicitly **not** claimed.

## What is enforced

### 1. Row-level security on every table

Every table has RLS enabled. Policies are written against `SECURITY DEFINER`
helpers so they can be evaluated without recursive policy lookups:

| Helper | Purpose |
|---|---|
| `has_role(role)` | Role check that also requires an active profile |
| `has_any_role(roles[])` | Multi-role check |
| `is_dispatch()` | `super_admin` or `dispatcher` |
| `is_staff()` | Any non-family role |
| `can_view_case(case_id)` | Dispatch, or the receiving hospital, or the assigned crew |
| `can_view_patient_identity(case_id)` | Narrower: dispatch, assigned crew, hospital **after** acceptance |
| `my_hospital_ids()` | Hospitals the user is linked to |
| `my_ambulance_ids()` | Vehicles the user is crew on |

### 2. Patient identity is separated

`emergency_patient_identity` holds name, caller and phone. It is a different table
from the operational case, with a narrower policy. A hospital user can see the
case (category, location, requirements, ETA) without seeing who the patient is
until they accept.

### 3. Mutating functions authorise themselves

`SECURITY DEFINER` functions bypass RLS, so each one calls `assert_dispatch()` or
`assert_staff()` at the top, and hospital-scoped functions additionally check
`is_hospital_user_of(hospital_id)`.

Verified: calling `approve_destination` without a session returns
`42501 Only dispatch staff can perform this action`.

### 4. State transitions are validated in the database

`transition_case()` reads `case_status_transitions` for the (from, to) pair and
checks the caller's role against `allowed_roles`. An illegal transition raises
`22023`. This is why the missing `NEW → HOSPITAL_SELECTED` row surfaced as a real
bug rather than being silently allowed.

### 5. Family access is tokenised and revocable

- A 24-byte random token is generated server-side.
- Only its SHA-256 hash is stored (`family_access_tokens.token_hash`).
- `family_case_view(token)` validates hash, expiry and revocation, increments a
  view counter, and returns **journey status only**: case number, category,
  status, destination hospital, ETA, milestone times.
- No clinical detail, no patient identity, no crew identity.
- Dispatch can revoke at any time; links expire (default 72 h).

### 6. Roles are never chosen by the user

Roles live in `user_roles`. The login form has no role selector. `getSessionUser()`
reads them from the database. A trigger (`tg_profiles_guard`) blocks non-admins
from changing their own `is_active`, `organization_id` or `email`.

### 7. Audit trail

| Table | Records |
|---|---|
| `emergency_case_events` | Every case action, with actor label and timestamp |
| `hospital_update_log` | Every capacity/specialist change: old value, new value, actor, reason |
| `audit_logs` | Administrative and clinical actions with before/after |
| `ambulance_status_history` | Vehicle status changes |
| `pre_alert_events` | Pre-alert state machine transitions |

### 8. Secrets

- The running app uses only the publishable key.
- No service-role key appears in client code or `NEXT_PUBLIC_*`.
- The demo-password script reads `SUPABASE_DB_URL` from the environment and is not
  part of the app bundle.
- `.env*` is gitignored; `.env.example` documents the variables.

### 9. Input validation

- Zod is available; RPC payloads are validated in SQL (types, ranges, enums).
- Coordinates are bounded by the map's `maxBounds`.
- Enum columns reject unknown values at the database level.
- Hazard radius is constrained to 25–5000 m.

## What is NOT claimed

- **Not certified compliant** with the DPDP Act 2023. The design follows its
  principles (minimum necessary data, purpose limitation, auditability), but
  compliance requires legal review, a DPIA, a grievance officer, and retention
  policy enforcement.
- **Not clinically certified.** No regulatory clearance as a medical device.
- **No rate limiting implemented** at the application layer. Nominatim requests are
  proxied and cached, but there is no per-user throttle. A production deployment
  should add one at the edge.
- **No encryption at rest beyond the platform default.** Supabase encrypts at rest;
  no field-level encryption is implemented.
- **No retention automation.** `platform_settings` has a slot for retention
  configuration, but no scheduled purge job runs.
- **Session handling** is Supabase's default JWT + refresh cookie. There is no
  explicit idle timeout beyond token expiry.

## Threat notes

| Scenario | Mitigation |
|---|---|
| Family link leaked | Expiry + revocation + minimum-necessary payload |
| Crew account stolen | Scoped to its own vehicle's assignments by RLS |
| Hospital user reads another hospital's cases | `can_view_case` requires membership in that hospital |
| Dispatcher account compromised | Full operational access by design; mitigated by audit log |
| Prompt injection via document content | Documents are data; the app never executes instructions from them |
| SQL injection | Parameterised RPCs and PostgREST; no string-built SQL from user input |

## Reporting

This is a prototype. Do not deploy it with real patient data without: a security
review, a DPIA, retention enforcement, rate limiting, and clinical sign-off on the
requirement templates.
