import { randomInt } from 'node:crypto';

/**
 * Алфавит без 0/O и 1/I — код диктуют голосом или вводят с пульта.
 * L допустима, поскольку цифра 1 исключена. 32^6 ≈ 1.07 млрд комбинаций.
 */
export const LINK_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const LINK_CODE_LENGTH = 6;

export const generateLinkCode = (): string => {
  let code = '';
  for (let i = 0; i < LINK_CODE_LENGTH; i += 1) {
    code += LINK_CODE_ALPHABET[randomInt(LINK_CODE_ALPHABET.length)];
  }
  return code;
};

export const normalizeLinkCode = (code: string): string => code.trim().toUpperCase();
