import {
  LINK_CODE_ALPHABET,
  LINK_CODE_LENGTH,
  generateLinkCode,
  normalizeLinkCode,
} from './link-code.util';

describe('link code util', () => {
  it('generates a 6-character code from an unambiguous alphabet', () => {
    for (let i = 0; i < 50; i += 1) {
      const code = generateLinkCode();
      expect(code).toHaveLength(LINK_CODE_LENGTH);
      for (const char of code) {
        expect(LINK_CODE_ALPHABET).toContain(char);
      }
      expect(code).not.toMatch(/[01OI]/);
    }
  });

  it('normalizes user input to uppercase and trims spaces', () => {
    expect(normalizeLinkCode('  k7m2qx ')).toBe('K7M2QX');
  });

  it('has enough entropy for a short-lived, rate-limited code', () => {
    expect(LINK_CODE_ALPHABET.length).toBeGreaterThanOrEqual(32);
    expect(LINK_CODE_ALPHABET.length ** LINK_CODE_LENGTH).toBeGreaterThan(1_000_000_000);
  });
});
