import {
  generateRefreshToken,
  hashRefreshToken,
} from './auth.constants';

describe('refresh token helpers', () => {
  it('returns an opaque raw token and stores only its SHA-256 hash', () => {
    const token = generateRefreshToken();
    expect(token.raw.length).toBeGreaterThan(60);
    expect(token.hash).toBe(hashRefreshToken(token.raw));
    expect(token.hash).toHaveLength(64);
    expect(token.hash).not.toContain(token.raw);
    expect(token.raw).not.toBe(token.hash);
  });

  it('generates unique tokens and ids', () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(a.raw).not.toBe(b.raw);
    expect(a.hash).not.toBe(b.hash);
    expect(a.id).not.toBe(b.id);
  });
});

