import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { requireAdmin, requireAuth, signToken } from '../apps/api/src/middleware/auth.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res as unknown as Response & { statusCode: number; body: unknown };
}

describe('Auth & role guards', () => {
  it('returns 401 when Authorization header is missing', () => {
    const req = { headers: {} } as Request;
    const res = createMockRes();
    const next = vi.fn();

    requireAuth(req, res, next);
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('allows valid fan token on requireAuth but blocks on requireAdmin with 403', () => {
    const fanToken = signToken({
      id: 'fan-1',
      email: 'fan@krikbuzz.live',
      name: 'Fan User',
      role: 'fan',
    });

    const req = { headers: { authorization: `Bearer ${fanToken}` } } as Request;
    const resAuth = createMockRes();
    const nextAuth = vi.fn();
    requireAuth(req, resAuth, nextAuth);
    expect(nextAuth).toHaveBeenCalledOnce();
    expect(req.user?.role).toBe('fan');

    const resAdmin = createMockRes();
    const nextAdmin = vi.fn();
    requireAdmin(req, resAdmin, nextAdmin);
    expect(resAdmin.statusCode).toBe(403);
    expect(nextAdmin).not.toHaveBeenCalled();
  });

  it('allows admin token on requireAdmin', () => {
    const adminToken = signToken({
      id: 'admin-1',
      email: 'admin@krikbuzz.live',
      name: 'Admin User',
      role: 'admin',
    });

    const req = { headers: { authorization: `Bearer ${adminToken}` } } as Request;
    const res = createMockRes();
    const next = vi.fn();

    requireAdmin(req, res, next);
    expect(next).toHaveBeenCalledOnce();
    expect(req.user?.role).toBe('admin');
  });
});
