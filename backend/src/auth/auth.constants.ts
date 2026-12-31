import { createHash, randomBytes, randomUUID } from 'node:crypto';

export const PASSWORD_BCRYPT_ROUNDS = 12;

/** SHA-256 (hex) от refresh-токена. В БД хранится только hash. */
export const hashRefreshToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

export const generateRefreshToken = (): { raw: string; hash: string; id: string } => {
  const raw = randomBytes(48).toString('base64url');
  return { raw, hash: hashRefreshToken(raw), id: randomUUID() };
};

