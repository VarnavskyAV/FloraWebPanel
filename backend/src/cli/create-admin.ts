import { PrismaClient, UserRole, UserStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { loadEnvIfMissing } from './cli-env';

const USAGE =
  'Usage: node dist/cli/create-admin.js --email admin@example.com --password "strong-password" [--nickname "Admin"] [--promote]';

const readFlag = (args: string[], name: string): string | undefined => {
  const index = args.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const value = args[index + 1];
  return value && !value.startsWith('--') ? value : undefined;
};

const main = async (): Promise<void> => {
  loadEnvIfMissing(['DATABASE_URL']);
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(USAGE);
    return;
  }

  const email = (readFlag(args, 'email') ?? process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = readFlag(args, 'password') ?? process.env.ADMIN_PASSWORD ?? '';
  const nickname = (readFlag(args, 'nickname') ?? process.env.ADMIN_NICKNAME ?? 'Administrator').trim();
  const promote = args.includes('--promote');

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('A valid --email is required.\n' + USAGE);
    process.exitCode = 1;
    return;
  }
  // Для администратора требуем более длинный пароль, чем для обычной регистрации.
  if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    console.error('--password must be 12..72 bytes long.\n' + USAGE);
    process.exitCode = 1;
    return;
  }

  const prisma = new PrismaClient();
  try {
    await prisma.$connect();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      if (!promote) {
        console.error(
          `User ${email} already exists. Nothing changed. ` +
            'Use --promote to grant ADMIN to this existing account (password is not changed).',
        );
        process.exitCode = 1;
        return;
      }
      const updated = await prisma.user.update({
        where: { id: existing.id },
        data: { role: UserRole.ADMIN },
      });
      console.log(`Promoted existing user ${updated.email} (${updated.id}) to ADMIN.`);
      return;
    }

    const created = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 12),
        nickname: nickname || 'Administrator',
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      },
    });
    console.log(`Created administrator ${created.email} (${created.id}).`);
  } finally {
    await prisma.$disconnect();
  }
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

