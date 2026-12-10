import type { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { hashRecoveryCode, totpCode } from './totp';
import { encryptTotpSecret } from './totp-crypto';

// Keep Nest's decorator metadata available without loading the ESM-only JWT
// dependency under the CommonJS Jest preset. Token issuance is spied below.
jest.mock('@nestjs/jwt', () => ({ JwtService: class JwtService {} }));

const EMAIL = 'mfa@example.test';
const PASSWORD = 'test-password';
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // Public RFC 6238 fixture.
const NOW = 1_700_000_000_000;
const STEP = 30_000;
const LOCK_MS = 10 * 60 * 1000;
const RECOVERY_CODE = '12345678-ABCDEFGH';
const WRONG_CODE = '000000';

// Only model the Prisma operations used by password login. In particular,
// updateMany must match the supplied filter against the live row, not the
// snapshot from findUnique or a queued success/failure response.
function setup() {
  const user = {
    id: 'user-1',
    email: EMAIL,
    passwordHash: bcrypt.hashSync(PASSWORD, 4),
    authEpoch: 3,
    totpEnabled: true,
    totpSecret: encryptTotpSecret(SECRET),
    totpLastCounter: null as number | null,
    totpFailedAttempts: 0,
    totpLockedUntil: null as Date | null,
  };
  const recovery = { userId: user.id, codeHash: hashRecoveryCode(RECOVERY_CODE), usedAt: null as Date | null };
  const prisma = {
    user: {
      findUnique: jest.fn(async ({ where }: { where: { email: string } }) =>
        where.email === user.email ? { ...user } : null),
      updateMany: jest.fn(async ({ where, data }: {
        where: { id: string; OR?: Array<{ totpLastCounter: null | { lt: number } }> };
        data: { totpLastCounter: number };
      }) => {
        if (where.id !== user.id) return { count: 0 };
        if (where.OR && !where.OR.some(({ totpLastCounter }) => {
          if (totpLastCounter === null) return user.totpLastCounter === null;
          return user.totpLastCounter !== null && user.totpLastCounter < totpLastCounter.lt;
        })) return { count: 0 };
        user.totpLastCounter = data.totpLastCounter;
        return { count: 1 };
      }),
      update: jest.fn(async ({ where, data }: {
        where: { id: string };
        data: { totpFailedAttempts?: number | { increment: number }; totpLockedUntil?: Date | null };
      }) => {
        if (where.id !== user.id) throw new Error('Missing user in test fixture');
        const attempts = data.totpFailedAttempts;
        if (typeof attempts === 'number') user.totpFailedAttempts = attempts;
        else if (attempts) user.totpFailedAttempts += attempts.increment;
        if (data.totpLockedUntil !== undefined) user.totpLockedUntil = data.totpLockedUntil;
        return { totpFailedAttempts: user.totpFailedAttempts };
      }),
    },
    recoveryCode: {
      updateMany: jest.fn(async ({ where, data }: {
        where: { userId: string; codeHash: string; usedAt?: null };
        data: { usedAt: Date };
      }) => {
        if (where.userId !== recovery.userId || where.codeHash !== recovery.codeHash ||
            (where.usedAt !== undefined && where.usedAt !== recovery.usedAt)) return { count: 0 };
        recovery.usedAt = data.usedAt;
        return { count: 1 };
      }),
    },
  };
  const sign = jest.fn(() => 'signed-test-token');
  const service = new AuthService(prisma as unknown as PrismaService, { sign } as unknown as JwtService);
  return { user, recovery, prisma, sign, login: (code: string) => service.login(EMAIL, PASSWORD, code) };
}

const counterAt = (time: number) => Math.floor(time / STEP);
const session = { accessToken: 'signed-test-token', user: { id: 'user-1', email: EMAIL } };

describe('AuthService password login with MFA', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] });
    jest.replaceProperty(process, 'env', { ...process.env, TOTP_ENCRYPTION_KEY: 'auth-service-spec-key' });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it.each([
    ['same', 0],
    ['lower', -1],
  ] as const)('rejects the %s in-window counter after claiming the current counter', async (_label, offset) => {
    const { login, user, sign, prisma } = setup();
    const current = totpCode(SECRET, NOW);
    const candidate = totpCode(SECRET, NOW + offset * STEP);

    await expect(login(current)).resolves.toEqual(session);
    expect(user.totpLastCounter).toBe(counterAt(NOW));

    await expect(login(candidate)).rejects.toThrow('Invalid two-factor code');
    // It reached the atomic claim: this was not a malformed or expired code.
    expect(prisma.user.updateMany).toHaveBeenCalledTimes(2);
    expect(prisma.user.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: { totpLastCounter: counterAt(NOW) + offset },
    }));
    expect(user.totpLastCounter).toBe(counterAt(NOW));
    expect(sign).toHaveBeenCalledTimes(1);
    expect(sign).toHaveBeenCalledWith({ sub: user.id, email: EMAIL, mfa: true, epoch: user.authEpoch });

    jest.setSystemTime(NOW + STEP);
    await expect(login(totpCode(SECRET, NOW + STEP))).resolves.toEqual(session);
    expect(user.totpLastCounter).toBe(counterAt(NOW) + 1);
    expect(sign).toHaveBeenCalledTimes(2);
  });

  it('clears a streak of failed attempts after a successful login', async () => {
    const { login, user, sign } = setup();
    for (let i = 1; i <= 4; i++) {
      await expect(login(WRONG_CODE)).rejects.toThrow('Invalid two-factor code');
      expect(user.totpFailedAttempts).toBe(i);
      expect(user.totpLockedUntil).toBeNull();
    }
    expect(sign).not.toHaveBeenCalled();

    await expect(login(totpCode(SECRET, NOW))).resolves.toEqual(session);
    expect(user.totpFailedAttempts).toBe(0);
    await expect(login(WRONG_CODE)).rejects.toThrow('Invalid two-factor code');
    expect(user.totpFailedAttempts).toBe(1);
    expect(user.totpLockedUntil).toBeNull();
    expect(sign).toHaveBeenCalledTimes(1);
  });

  it('locks after five failures, rejects a valid code during lockout, and clears the expired lock on success', async () => {
    const { login, user, sign, prisma } = setup();
    for (let i = 0; i < 5; i++) {
      await expect(login(WRONG_CODE)).rejects.toThrow('Invalid two-factor code');
    }
    expect(user.totpLockedUntil).toEqual(new Date(NOW + LOCK_MS));
    expect(user.totpFailedAttempts).toBe(0);

    jest.setSystemTime(NOW + LOCK_MS - 1);
    const lockedCode = totpCode(SECRET);
    const updatesBefore = prisma.user.update.mock.calls.length;
    await expect(login(lockedCode)).rejects.toThrow('Too many failed two-factor attempts');
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.user.update).toHaveBeenCalledTimes(updatesBefore);
    expect(user.totpLastCounter).toBeNull();
    expect(sign).not.toHaveBeenCalled();

    jest.setSystemTime(NOW + LOCK_MS);
    // Still the same TOTP step, so expiry alone changes the outcome.
    await expect(login(lockedCode)).resolves.toEqual(session);
    expect(user.totpLockedUntil).toBeNull();
    expect(user.totpFailedAttempts).toBe(0);
    expect(sign).toHaveBeenCalledTimes(1);
  });

  it('consumes a recovery code once without advancing the TOTP counter', async () => {
    const { login, user, recovery, sign } = setup();
    await expect(login(RECOVERY_CODE)).resolves.toEqual(session);
    expect(recovery.usedAt).toEqual(new Date(NOW));
    expect(user.totpLastCounter).toBeNull();

    jest.setSystemTime(NOW + 1);
    await expect(login(RECOVERY_CODE)).rejects.toThrow('Invalid two-factor code');
    expect(recovery.usedAt).toEqual(new Date(NOW));
    expect(sign).toHaveBeenCalledTimes(1);
  });
});
