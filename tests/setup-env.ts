import { existsSync } from "node:fs";

// Tests read the same .env.local the app does, so the database tests find a local database
// when there is one and skip themselves when there is not.
for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}
