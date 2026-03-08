import { PrismaClient } from '../generated/client/index.js';

const globalForPrisma = globalThis as unknown as {
  prismaWrite: PrismaClient | undefined;
  prismaRead: PrismaClient | undefined;
};

export const prismaWrite =
  globalForPrisma.prismaWrite ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === 'development'
        ? ['query', 'error', 'warn']
        : ['error'],
  });

export const prismaRead =
  globalForPrisma.prismaRead ??
  new PrismaClient({
    datasources: {
      db: { url: process.env.DATABASE_READ_URL || process.env.DATABASE_URL },
    },
    log: ['error'],
  });

// Soft-delete middleware — auto-filter deletedAt records on prismaWrite only
prismaWrite.$use(async (params, next) => {
  if (
    ['findMany', 'findFirst', 'findUnique'].includes(params.action ?? '')
  ) {
    if (params.model === 'Case' || params.model === 'User') {
      params.args = params.args ?? {};
      params.args.where = { ...params.args.where, deletedAt: null };
    }
  }
  return next(params);
});

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prismaWrite = prismaWrite;
  globalForPrisma.prismaRead = prismaRead;
}

export * from '../generated/client/index.js';
