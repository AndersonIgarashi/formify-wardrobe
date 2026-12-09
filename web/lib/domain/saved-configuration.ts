import { z } from "zod";
import { WardrobeConfigSchema } from "./config";
import { buildLayout } from "./layout";
import type { MaterialPreset } from "./materials";
import { buildQuote } from "./pricing";

export const ConfigurationIdSchema = z.uuid();

export const ConfigurationNameSchema = z
  .string()
  .trim()
  .min(1, "Give the design a name")
  .max(60, "Keep the name under 60 characters");

export const ConfigurationInputSchema = z.strictObject({
  name: ConfigurationNameSchema,
  config: WardrobeConfigSchema,
});

export const SavedConfigurationSchema = z.strictObject({
  id: ConfigurationIdSchema,
  name: ConfigurationNameSchema,
  config: WardrobeConfigSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const ConfigurationSummarySchema = z.strictObject({
  id: ConfigurationIdSchema,
  name: z.string(),
  updatedAt: z.iso.datetime(),
  width: z.int(),
  height: z.int(),
  depth: z.int(),
  columns: z.int(),
  /** At today's prices, so a saved design's price follows the catalog. */
  priceCents: z.int(),
});

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});

export type ConfigurationInput = z.infer<typeof ConfigurationInputSchema>;
export type SavedConfiguration = z.infer<typeof SavedConfigurationSchema>;
export type ConfigurationSummary = z.infer<typeof ConfigurationSummarySchema>;
export type ApiIssue = NonNullable<z.infer<typeof ApiErrorSchema>["error"]["issues"]>[number];

export function summarize(
  { id, name, updatedAt, config }: Pick<SavedConfiguration, "id" | "name" | "updatedAt" | "config">,
  catalog: readonly MaterialPreset[],
): ConfigurationSummary {
  return {
    id,
    name,
    updatedAt,
    ...config.dimensions,
    columns: config.columns.length,
    priceCents: buildQuote(config, buildLayout(config), catalog).totalCents,
  };
}
