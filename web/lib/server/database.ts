import { createClient, type Client } from "@libsql/client";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS configurations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    schema_version INTEGER NOT NULL,
    data TEXT NOT NULL CHECK (json_valid(data)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS configurations_updated_at ON configurations (updated_at DESC)",
];

export async function openDatabase(url: string, authToken?: string): Promise<Client> {
  const client = createClient({ url, authToken });
  await client.batch(SCHEMA, "write");
  return client;
}

const shared = globalThis as typeof globalThis & { wardrobeDatabase?: Promise<Client> };

/** One client per process, kept on `globalThis` so hot reloads in development reuse it. */
export function getDatabase(): Promise<Client> {
  shared.wardrobeDatabase ??= openDatabase(
    process.env.TURSO_DATABASE_URL ?? "file:local.db",
    process.env.TURSO_AUTH_TOKEN,
  ).catch((error: unknown) => {
    shared.wardrobeDatabase = undefined;
    throw error;
  });
  return shared.wardrobeDatabase;
}
