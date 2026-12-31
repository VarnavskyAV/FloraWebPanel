import { existsSync } from 'node:fs';

/**
 * CLI-команды запускаются и внутри контейнера (env уже проброшен), и локально.
 * Локально подхватываем .env, но никогда не перетираем уже заданные переменные.
 */
export const loadEnvIfMissing = (requiredKeys: string[]): void => {
  if (requiredKeys.every((key) => Boolean(process.env[key]))) return;
  const loader = (process as unknown as { loadEnvFile?: (path: string) => void }).loadEnvFile;
  if (!loader) return;
  for (const file of ['.env', '../.env']) {
    if (!existsSync(file)) continue;
    try {
      loader(file);
      return;
    } catch {
      // некорректный .env — пусть Prisma/команда сообщит об отсутствии переменных
    }
  }
};

