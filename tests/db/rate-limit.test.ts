/**
 * The shared rate limiter, against a real database.
 *
 * The point of moving it out of memory was that a serverless host runs many instances and a
 * burst spread across them passed every one. That cannot be shown with a fake, so these tests
 * fire real concurrent requests at real Postgres.
 */

import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { PrismaRateLimiter } from "@/adapters/rate-limit/prisma-rate-limiter";
import { prisma } from "@/adapters/db/prisma/client";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const describeDb = connectionString ? describe : describe.skip;

describeDb("the shared rate limiter", () => {
  const limiter = new PrismaRateLimiter();
  const keys: string[] = [];
  const freshKey = () => {
    const key = `test:${randomUUID()}`;
    keys.push(key);
    return key;
  };

  beforeAll(async () => {
    await prisma.$queryRaw`SELECT 1`;
  });

  afterAll(async () => {
    await prisma.rateLimitWindow.deleteMany({ where: { key: { in: keys } } });
  });

  it("allows up to the limit and refuses after it", async () => {
    const key = freshKey();
    for (let i = 0; i < 3; i += 1) {
      expect((await limiter.check(key, 3, 60_000)).allowed).toBe(true);
    }
    const refused = await limiter.check(key, 3, 60_000);
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("lets exactly the limit through when they all arrive at once", async () => {
    // THE test. Ten requests fired together against a limit of four: a read-then-write would
    // let several of them read the same count and all be allowed. One statement cannot.
    const key = freshKey();
    const results = await Promise.all(
      Array.from({ length: 10 }, () => limiter.check(key, 4, 60_000)),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(4);
    expect(results.filter((r) => !r.allowed)).toHaveLength(6);
  });

  it("counts a second key separately, concurrently", async () => {
    const [a, b] = [freshKey(), freshKey()];
    const results = await Promise.all([
      ...Array.from({ length: 5 }, () => limiter.check(a, 2, 60_000)),
      ...Array.from({ length: 5 }, () => limiter.check(b, 2, 60_000)),
    ]);
    expect(results.filter((r) => r.allowed)).toHaveLength(4);
  });

  it("starts a new window once the old one has ended", async () => {
    const key = freshKey();
    // A window of a few milliseconds, so this does not need a fake clock.
    expect((await limiter.check(key, 1, 50)).allowed).toBe(true);
    expect((await limiter.check(key, 1, 50)).allowed).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect((await limiter.check(key, 1, 50)).allowed).toBe(true);
  });

  it("leaves one row per key, however many requests there were", async () => {
    const key = freshKey();
    await Promise.all(Array.from({ length: 8 }, () => limiter.check(key, 99, 60_000)));
    const rows = await prisma.rateLimitWindow.findMany({ where: { key } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.count).toBe(8);
  });

  it("sweeps expired windows and keeps live ones", async () => {
    const [stale, live] = [freshKey(), freshKey()];
    await limiter.check(stale, 5, 1);
    await limiter.check(live, 5, 600_000);
    await new Promise((resolve) => setTimeout(resolve, 60));

    await limiter.sweep();
    expect(await prisma.rateLimitWindow.findUnique({ where: { key: stale } })).toBeNull();
    expect(await prisma.rateLimitWindow.findUnique({ where: { key: live } })).not.toBeNull();
  });
});
