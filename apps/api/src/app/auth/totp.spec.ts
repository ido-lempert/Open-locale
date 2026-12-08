import { base32Decode, base32Encode, generateRecoveryCodes, generateTotpSecret, hashRecoveryCode, otpauthUrl, totpCode, verifyTotp } from './totp';
import { decryptTotpSecret, encryptTotpSecret, DEV_FALLBACK_TOTP_KEY } from './totp-crypto';

// RFC 6238 Appendix B, SHA-1 secret "12345678901234567890" (6-digit tail of the 8-digit vectors).
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));
const RFC_VECTORS: Array<[number, string]> = [
  [59, '287082'], [1111111109, '081804'], [1111111111, '050471'],
  [1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130'],
];

describe('TOTP (RFC 6238)', () => {
  it.each(RFC_VECTORS)('matches the RFC vector at t=%d', (t, code) => {
    expect(totpCode(RFC_SECRET, t * 1000)).toBe(code);
    expect(verifyTotp(RFC_SECRET, code, t * 1000)).toBe(true);
  });
  it('accepts +-1 step of clock skew and rejects +-2', () => {
    const t = 1_700_000_000_000;
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, t - 30_000), t)).toBe(true);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, t + 30_000), t)).toBe(true);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, t - 60_000), t)).toBe(false);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, t + 60_000), t)).toBe(false);
  });
  it('rejects malformed codes without throwing', () => {
    for (const bad of ['', '12345', '1234567', '12345a', ' 123456', '123 456', '１２３４５６']) {
      expect(verifyTotp(RFC_SECRET, bad, 59_000)).toBe(false);
    }
  });
  it('rejects a code from a different secret', () => {
    expect(verifyTotp(generateTotpSecret(), '287082', 59_000)).toBe(false);
  });
  it('base32 round-trips and generated secrets are 160-bit', () => {
    const s = generateTotpSecret();
    expect(s).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(s)).toHaveLength(20);
    expect(base32Encode(base32Decode(s))).toBe(s);
    expect(base32Decode('gezd gnbv gy3t qojq====').toString()).toBe('1234567890');
  });
  it('otpauth URL carries issuer, 6 digits and a 30s period', () => {
    const u = new URL(otpauthUrl('ABCDEFGH', 'a+b@example.com'));
    expect(u.protocol).toBe('otpauth:'); expect(u.host).toBe('totp');
    expect(decodeURIComponent(u.pathname)).toBe('/Open-locale:a+b@example.com');
    expect(u.searchParams.get('secret')).toBe('ABCDEFGH');
    expect(u.searchParams.get('issuer')).toBe('Open-locale');
    expect(u.searchParams.get('digits')).toBe('6');
    expect(u.searchParams.get('period')).toBe('30');
  });
});

describe('recovery codes', () => {
  it('are unique, well-formed and hash case/space-insensitively', () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    for (const c of codes) expect(c).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}-[0-9A-HJKMNP-TV-Z]{8}$/);
    expect(hashRecoveryCode(` ${codes[0].toLowerCase()} `)).toBe(hashRecoveryCode(codes[0]));
    expect(hashRecoveryCode(codes[0])).not.toBe(hashRecoveryCode(codes[1]));
    expect(hashRecoveryCode(codes[0])).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('TOTP secret encryption at rest', () => {
  const original = { ...process.env };
  afterEach(() => { process.env = { ...original }; });
  it('round-trips with random IV and detects tampering', () => {
    process.env.TOTP_ENCRYPTION_KEY = 'a-long-enough-test-key';
    const a = encryptTotpSecret('SECRET'), b = encryptTotpSecret('SECRET');
    expect(a).not.toBe(b);
    expect(decryptTotpSecret(a)).toBe('SECRET');
    const parts = a.split(':'); const ct = Buffer.from(parts[4], 'base64'); ct[0] ^= 1; parts[4] = ct.toString('base64');
    expect(() => decryptTotpSecret(parts.join(':'))).toThrow();
  });
  it('fails to decrypt under a different key', () => {
    process.env.TOTP_ENCRYPTION_KEY = 'a-long-enough-test-key';
    const a = encryptTotpSecret('SECRET');
    process.env.TOTP_ENCRYPTION_KEY = 'another-long-enough-key';
    expect(() => decryptTotpSecret(a)).toThrow();
  });
  it('refuses the dev fallback in production, the well-known value, and short keys', () => {
    delete process.env.TOTP_ENCRYPTION_KEY; (process.env as any).NODE_ENV = 'production';
    expect(() => encryptTotpSecret('x')).toThrow('required');
    (process.env as any).NODE_ENV = 'test';
    process.env.TOTP_ENCRYPTION_KEY = DEV_FALLBACK_TOTP_KEY;
    expect(() => encryptTotpSecret('x')).toThrow('built-in');
    process.env.TOTP_ENCRYPTION_KEY = 'short';
    expect(() => encryptTotpSecret('x')).toThrow('16 characters');
  });
  it('rejects unknown encodings', () => {
    expect(() => decryptTotpSecret('plain:v9:a:b:c')).toThrow('Unknown');
  });
});
