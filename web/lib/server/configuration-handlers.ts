import { buildLayout } from "@/lib/domain/layout";
import type { MaterialPreset } from "@/lib/domain/materials";
import { buildQuote } from "@/lib/domain/pricing";
import {
  ConfigurationIdSchema,
  ConfigurationInputSchema,
  summarize,
  type ConfigurationInput,
} from "@/lib/domain/saved-configuration";
import type { ConfigurationRepository } from "./configuration-repository";
import { ApiError, json, parseBody, readJson, respond } from "./http";

const notFound = () => new ApiError(404, "not_found", "No saved configuration has this id");

function knownId(id: string): string {
  if (!ConfigurationIdSchema.safeParse(id).success) throw notFound();
  return id;
}

function found<T>(value: T | null): T {
  if (value === null) throw notFound();
  return value;
}

/**
 * The HTTP behaviour of the configurations API, apart from Next.js: each handler takes a
 * standard `Request` and returns a standard `Response`, so the routes stay one line long
 * and the tests run against an in-memory database.
 */
export function createConfigurationHandlers(
  open: () => Promise<ConfigurationRepository>,
  catalog: readonly MaterialPreset[],
) {
  const readInput = async (request: Request): Promise<ConfigurationInput> => {
    const input = parseBody(ConfigurationInputSchema, await readJson(request));
    const unknown = Object.entries(input.config.materials).filter(
      ([, materialId]) => !catalog.some((material) => material.id === materialId),
    );
    if (unknown.length > 0) {
      throw new ApiError(
        400,
        "unknown_material",
        "The configuration uses a material that is not in the catalog",
        unknown.map(([slot, materialId]) => ({
          path: `config.materials.${slot}`,
          message: `Unknown material "${materialId}"`,
        })),
      );
    }
    return input;
  };

  return {
    list: () =>
      respond(async () => json((await (await open()).list()).map((saved) => summarize(saved, catalog)))),

    create: (request: Request) =>
      respond(async () => {
        const input = await readInput(request);
        const saved = await (await open()).create(input);
        return json(saved, 201, { Location: `/api/configurations/${saved.id}` });
      }),

    read: (id: string) => respond(async () => json(found(await (await open()).find(knownId(id))))),

    /** The cut list, hardware and price of a saved design, from the same function the editor runs. */
    quote: (id: string) =>
      respond(async () => {
        const { config } = found(await (await open()).find(knownId(id)));
        return json(buildQuote(config, buildLayout(config), catalog));
      }),

    update: (id: string, request: Request) =>
      respond(async () => {
        const input = await readInput(request);
        return json(found(await (await open()).update(knownId(id), input)));
      }),

    remove: (id: string) =>
      respond(async () => {
        if (!(await (await open()).remove(knownId(id)))) throw notFound();
        return new Response(null, { status: 204 });
      }),
  };
}
