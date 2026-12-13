/**
 * Network mocks for the Feature 42 suites. They answer like the RBAC (#174) and Analytics
 * (#149) contracts, and record every call so tests can assert what the dashboard sent.
 */
import type { Page, Request } from '@playwright/test';
import {
  API,
  MEMBERS_TENANT_A,
  SUMMARY_TENANT_A,
  membership,
  onPath,
  underPath,
  type ErrorEnvelope,
  type Membership,
  type Role,
  type VolumeSummary,
} from './contract';

export interface Recorder {
  calls: Request[];
  /** Calls whose path starts with the prefix, optionally filtered by method. */
  to: (prefix: string, method?: string) => Request[];
}

/** Records every request the page sends to the APIs (registered first, so it sees all). */
export async function recordApiCalls(page: Page): Promise<Recorder> {
  const calls: Request[] = [];
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/v1/api/') || path.startsWith('/api/v1/')) calls.push(req);
  });
  return {
    calls,
    to: (prefix, method) =>
      calls.filter(
        (r) => new URL(r.url()).pathname.startsWith(prefix) && (!method || r.method() === method)
      ),
  };
}

const json = (status: number, body: unknown) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

export const errorBody = (code: string, message: string): ErrorEnvelope => ({
  error: { code, message, request_id: '01HVXL7Q2M3N4P5R6S7T8V9W0X' },
});

/** `GET /v1/api/me/memberships`: the signed-in user has `role` in tenant A. */
export async function mockMe(page: Page, role: Role): Promise<void> {
  await page.route(onPath(API.myMemberships), (route) =>
    route.fulfill(json(200, { items: [membership(role)] }))
  );
}

/**
 * Members API of #174. Keeps an in-memory list so a role change is reflected in the next read,
 * and applies the "at least one admin" rule (409) like the server.
 */
export async function mockMembers(
  page: Page,
  initial: Membership[] = MEMBERS_TENANT_A
): Promise<{ members: () => Membership[] }> {
  let members = initial.map((m) => ({ ...m }));
  await page.route(underPath('/v1/api/tenants/'), async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const m = path.match(/^\/v1\/api\/tenants\/([^/]+)\/members(?:\/([^/]+))?$/);
    if (!m) return route.fallback();
    const [, tenantId, userId] = m;
    const own = members.filter((x) => x.tenant_id === tenantId);

    if (req.method() === 'GET' && !userId) {
      return route.fulfill(json(200, { items: own, next_cursor: null }));
    }
    if (req.method() === 'PATCH' && userId) {
      const target = own.find((x) => x.user_id === userId);
      if (!target) return route.fulfill(json(404, errorBody('not_found', 'Resource not found.')));
      const { role } = req.postDataJSON() as { role: Role };
      const admins = own.filter((x) => x.role === 'admin');
      if (target.role === 'admin' && role !== 'admin' && admins.length === 1) {
        return route.fulfill(
          json(409, errorBody('last_admin', 'A tenant must always keep at least one admin.'))
        );
      }
      target.role = role;
      target.updated_at = '2026-12-13T10:00:00Z';
      members = members.map((x) => (x.user_id === userId && x.tenant_id === tenantId ? target : x));
      return route.fulfill(json(200, target));
    }
    return route.fallback();
  });
  return { members: () => members };
}

type SummaryAnswer = VolumeSummary | { status: number; code: string };

/**
 * `GET /api/v1/analytics/volume/summary`. Answers are used in order, one per call; the last
 * one repeats. An answer is either a summary or an error status with its code.
 */
export async function mockVolumeSummary(
  page: Page,
  ...answers: SummaryAnswer[]
): Promise<{ callCount: () => number }> {
  const queue = answers.length ? answers : [SUMMARY_TENANT_A];
  let calls = 0;
  await page.route(onPath(API.volumeSummary), (route) => {
    const answer = queue[Math.min(calls, queue.length - 1)];
    calls += 1;
    if ('status' in answer) {
      return route.fulfill(json(answer.status, errorBody(answer.code, 'Not available.')));
    }
    const asked = new URL(route.request().url()).searchParams.get('tenant_id');
    return route.fulfill(json(200, { ...answer, tenant_id: asked ?? answer.tenant_id }));
  });
  return { callCount: () => calls };
}
