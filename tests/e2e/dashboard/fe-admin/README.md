# Feature 42 E2E tests: admin and analytics UI (`42/TEST`)

Failing-first end-to-end tests for **Feature 42** (`frontend/dashboard`, admin pages). They
describe what `42/IMP` must build and fail until it exists.

## Contracts these tests follow

| Contract | Source | Used for |
|---|---|---|
| RBAC and membership | `.github/doc/api/gateway.yaml` (Feature 16, PR #174) | `/v1/api/me/memberships`, `/v1/api/tenants/{tenantId}/members`, roles, "admin only" changes, last-admin `409` |
| Waste-volume analytics | `docs/api/analytics.yaml` (Feature 45, PR #149) | `/api/v1/analytics/volume/summary`, admin-only `tenant_id` |
| Tenant guard | `docs/api/common/tenant-guard.yaml` (Feature 17, PR #264) | G1 (no client identity headers), G4/G7, T10 (admin cross-tenant read) |
| Palette | `services/map/style/palette.json` (Feature 25, PR #243) | bucket ids `empty` ... `overflow`, `unknown` |

Choices made where contracts are missing or disagree are marked `PENDING` in `contract.ts`.

## What is tested

| File | Covers |
|---|---|
| `admin-members.spec.ts` | Admin sees only their tenant's members; role change sends `PATCH` with `{ "role" }` only; demoting the last admin is refused (`409`); a non-admin gets a read-only list and sends no change; a citizen gets "access denied" and no member data is requested; no `X-Tenant-Id` / `X-User-Id` sent by the browser |
| `admin-analytics.spec.ts` | Location counts for every palette bucket, overflow share and data age; a non-admin never sends `tenant_id` and has no tenant picker; an admin can read another district (T10); `403` shows a clear message; `503` offers a working retry |

`mocks.ts` answers like the contracts (including the last-admin rule) and records every API
call so tests can assert what the dashboard sent.

## Run

```bash
cd tests/e2e/dashboard/fe-admin
npm ci
npx playwright install chromium
npm run typecheck
npx playwright test --list                  # 10 tests in 2 files
DASHBOARD_URL=http://localhost:3000 npm test
```

## Expected result today

All 10 tests fail with `ERR_CONNECTION_REFUSED`: there is no dashboard on `DASHBOARD_URL` yet.
That is the `SUB_MODULES.md` first deliverable for the TEST role.

## Known gaps

- Role names differ: `operator` in #174, `supervisor` in #178 and #149 (#197). These tests use
  #174's names.
- Prefixes differ: `/v1/api/...` (#174) vs `/api/v1/...` (#149).
- Dashboard routes (`/admin/members`, `/admin/analytics`) are not specified yet; 42/IMP should
  confirm them.
- Feature 15 (tenant CRUD) has no contract yet, so tenant creation and suspension are not
  tested. They will be added once #117/15-IMP define them.
- Own Playwright setup until Feature 50 provides a shared harness.
