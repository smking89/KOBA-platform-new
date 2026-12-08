import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { kobabotPrisma?: PrismaClient };

/** One shared Prisma client per process (survives hot reload in dev). */
export const prisma: PrismaClient = globalForPrisma.kobabotPrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.kobabotPrisma = prisma;

export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
