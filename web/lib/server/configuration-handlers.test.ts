import { beforeEach, describe, expect, it } from "vitest";
import { createDefaultConfig } from "@/lib/domain/defaults";
import { buildLayout } from "@/lib/domain/layout";
import { MATERIALS } from "@/lib/domain/materials";
import { buildQuote } from "@/lib/domain/pricing";
import {
  ApiErrorSchema,
  ConfigurationSummarySchema,
  SavedConfigurationSchema,
} from "@/lib/domain/saved-configuration";
import { createConfigurationHandlers } from "./configuration-handlers";
import { createConfigurationRepository } from "./configuration-repository";
import { openDatabase } from "./database";

const MISSING_ID = "6f1c2f0e-8a0b-4c53-9d5e-2b7f1a9c4e10";

const post = (body: unknown) =>
  new Request("http://test/api/configurations", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const errorOf = async (response: Response) => ApiErrorSchema.parse(await response.json()).error;

describe("configurations API", () => {
  let api: ReturnType<typeof createConfigurationHandlers>;
  let clock: number;

  beforeEach(async () => {
    const db = await openDatabase(":memory:");
    clock = Date.UTC(2026, 11, 7, 12);
    const repository = createConfigurationRepository(db, () => new Date((clock += 1000)));
    api = createConfigurationHandlers(async () => repository, MATERIALS);
  });

  const create = async (name: string, config = createDefaultConfig()) =>
    SavedConfigurationSchema.parse(await (await api.create(post({ name, config }))).json());

  it("creates a configuration and reads it back unchanged", async () => {
    const config = createDefaultConfig();
    const response = await api.create(post({ name: "  Hallway  ", config }));
    const saved = SavedConfigurationSchema.parse(await response.json());

    expect(response.status).toBe(201);
    expect(response.headers.get("Location")).toBe(`/api/configurations/${saved.id}`);
    expect(saved).toMatchObject({ name: "Hallway", config, createdAt: saved.updatedAt });

    const read = await api.read(saved.id);
    expect(read.status).toBe(200);
    expect(await read.json()).toEqual(saved);
  });

  it("lists the newest change first, with the size read from the stored JSON", async () => {
    const first = await create("First");
    const second = await create("Second");
    const wide = createDefaultConfig();
    wide.columns = wide.columns.slice(0, 2);
    wide.dimensions.width = wide.columns.reduce((sum, column) => sum + column.width, 3 * 18);
    await api.update(first.id, post({ name: "First, narrower", config: wide }));

    const list = ConfigurationSummarySchema.array().parse(await (await api.list()).json());

    expect(list.map((item) => item.id)).toEqual([first.id, second.id]);
    expect(list[0]).toMatchObject({
      name: "First, narrower",
      width: wide.dimensions.width,
      height: 2200,
      depth: 600,
      columns: 2,
      priceCents: buildQuote(wide, buildLayout(wide), MATERIALS).totalCents,
    });
    expect(list[1].priceCents).toBeGreaterThan(list[0].priceCents);
  });

  it("quotes a saved design with the function the editor runs", async () => {
    const config = { ...createDefaultConfig(), materials: { carcass: "white", fronts: "walnut" } };
    const saved = await create("Quoted", config);

    const response = await api.quote(saved.id);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(buildQuote(config, buildLayout(config), MATERIALS));
    expect((await api.quote(MISSING_ID)).status).toBe(404);
  });

  it("updates in place and keeps the creation date", async () => {
    const saved = await create("Bedroom");
    const config = { ...createDefaultConfig(), materials: { carcass: "white", fronts: "walnut" } };

    const response = await api.update(saved.id, post({ name: "Bedroom v2", config }));
    const updated = SavedConfigurationSchema.parse(await response.json());

    expect(response.status).toBe(200);
    expect(updated).toMatchObject({ id: saved.id, name: "Bedroom v2", config, createdAt: saved.createdAt });
    expect(updated.updatedAt > saved.updatedAt).toBe(true);
  });

  it("deletes once, then reports the configuration as missing", async () => {
    const saved = await create("Temporary");

    expect((await api.remove(saved.id)).status).toBe(204);
    expect((await api.remove(saved.id)).status).toBe(404);
    expect((await api.read(saved.id)).status).toBe(404);
  });

  it("answers 404 for an id that does not exist or is not an id at all", async () => {
    for (const id of [MISSING_ID, "1; DROP TABLE configurations", ""]) {
      const response = await api.read(id);
      expect(response.status, id).toBe(404);
      expect((await errorOf(response)).code).toBe("not_found");
    }
    const body = post({ name: "Ghost", config: createDefaultConfig() });
    expect((await api.update(MISSING_ID, body)).status).toBe(404);
  });

  it("rejects a body that is not JSON", async () => {
    const response = await api.create(post("{ name: "));
    expect(response.status).toBe(400);
    expect((await errorOf(response)).code).toBe("invalid_json");
  });

  it("rejects a configuration that breaks the schema and says where", async () => {
    const config = createDefaultConfig();
    config.columns[0].width = 5;
    const response = await api.create(post({ name: "", config }));
    const error = await errorOf(response);

    expect(response.status).toBe(400);
    expect(error.code).toBe("validation_failed");
    expect(error.issues?.map((issue) => issue.path)).toEqual(
      expect.arrayContaining(["name", "config.columns.0.width", "config.columns"]),
    );
    expect(await (await api.list()).json()).toEqual([]);
  });

  it("rejects a material that is not in the catalog", async () => {
    const config = { ...createDefaultConfig(), materials: { carcass: "oak", fronts: "mahogany" } };
    const response = await api.create(post({ name: "Unknown finish", config }));
    const error = await errorOf(response);

    expect(response.status).toBe(400);
    expect(error.code).toBe("unknown_material");
    expect(error.issues).toEqual([{ path: "config.materials.fronts", message: 'Unknown material "mahogany"' }]);
  });

  it("rejects fields the schema does not know and oversized bodies", async () => {
    const extra = await api.create(post({ name: "Extra", config: createDefaultConfig(), owner: "me" }));
    expect(extra.status).toBe(400);

    const huge = await api.create(post({ name: "Huge", config: createDefaultConfig(), padding: "x".repeat(40_000) }));
    expect(huge.status).toBe(413);
  });
});
