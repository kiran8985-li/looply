import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Next.js reads .env.local; the Prisma CLI does not, so load it here. Values stay on the
// owner's machine and in Vercel's environment variables — never in the repository.
for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Migrate needs a direct (unpooled) connection. On Supabase that is DIRECT_URL;
    // locally both point at the same database.
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
