import { PrismaClient } from '@prisma/client';

const buildDatabaseUrl = (): string | undefined => {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) return undefined;

  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', '5');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', '20');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
};

const databaseUrl = buildDatabaseUrl();

export const prisma = new PrismaClient(
  databaseUrl
    ? {
        datasources: {
          db: { url: databaseUrl },
        },
      }
    : undefined,
);
