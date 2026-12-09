import type { Client, Row } from "@libsql/client";
import {
  SavedConfigurationSchema,
  type ConfigurationInput,
  type SavedConfiguration,
} from "@/lib/domain/saved-configuration";

const LIST_LIMIT = 100;

const toSaved = (row: Row): SavedConfiguration =>
  SavedConfigurationSchema.parse({
    id: row.id,
    name: row.name,
    config: JSON.parse(String(row.data)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });

export function createConfigurationRepository(db: Client, now: () => Date = () => new Date()) {
  return {
    /** Whole records, because a summary's price needs the full configuration. */
    async list(): Promise<SavedConfiguration[]> {
      const { rows } = await db.execute({
        sql: `SELECT id, name, data, created_at, updated_at
              FROM configurations
              ORDER BY updated_at DESC, id
              LIMIT ?`,
        args: [LIST_LIMIT],
      });
      return rows.map(toSaved);
    },

    async find(id: string): Promise<SavedConfiguration | null> {
      const { rows } = await db.execute({
        sql: "SELECT id, name, data, created_at, updated_at FROM configurations WHERE id = ?",
        args: [id],
      });
      return rows[0] ? toSaved(rows[0]) : null;
    },

    async create({ name, config }: ConfigurationInput): Promise<SavedConfiguration> {
      const id = crypto.randomUUID();
      const timestamp = now().toISOString();
      await db.execute({
        sql: `INSERT INTO configurations (id, name, schema_version, data, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [id, name, config.schemaVersion, JSON.stringify(config), timestamp, timestamp],
      });
      return { id, name, config, createdAt: timestamp, updatedAt: timestamp };
    },

    async update(id: string, { name, config }: ConfigurationInput): Promise<SavedConfiguration | null> {
      const timestamp = now().toISOString();
      const { rows } = await db.execute({
        sql: `UPDATE configurations
              SET name = ?, schema_version = ?, data = ?, updated_at = ?
              WHERE id = ?
              RETURNING created_at`,
        args: [name, config.schemaVersion, JSON.stringify(config), timestamp, id],
      });
      return rows[0]
        ? { id, name, config, createdAt: String(rows[0].created_at), updatedAt: timestamp }
        : null;
    },

    async remove(id: string): Promise<boolean> {
      const { rowsAffected } = await db.execute({
        sql: "DELETE FROM configurations WHERE id = ?",
        args: [id],
      });
      return rowsAffected > 0;
    },
  };
}

export type ConfigurationRepository = ReturnType<typeof createConfigurationRepository>;
