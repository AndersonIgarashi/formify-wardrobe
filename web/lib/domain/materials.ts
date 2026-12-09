import { z } from "zod";
import catalog from "@/data/wood-presets.json";
import { MaterialIdSchema } from "./config";

const HexColorSchema = z.string().regex(/^#[0-9a-f]{6}$/);
const unit = z.number().min(0).max(1);

/** Lengths are in metres, scales in cycles per metre: the shader works in scene units. */
export const WoodParamsSchema = z.strictObject({
  colorLight: HexColorSchema,
  colorDark: HexColorSchema,
  ringScale: z.number().min(10).max(600),
  ringContrast: unit,
  ringSharpness: z.number().min(0.5).max(8),
  ringDistortion: z.number().min(0).max(0.05),
  taper: z.number().min(0).max(0.2),
  crown: unit,
  leafWidth: z.number().min(0.05).max(2),
  match: unit,
  seam: unit,
  toneVariation: unit,
  fiberStrength: unit,
  fiberScale: z.number().min(50).max(4000),
  mottle: unit,
  poreStrength: unit,
  poreScale: z.number().min(50).max(8000),
  poreDensity: unit,
  roughness: unit,
  bump: z.number().min(0).max(0.001),
  clearcoat: unit,
  clearcoatRoughness: unit,
});

export const MaterialPresetSchema = z.strictObject({
  id: MaterialIdSchema,
  name: z.string().min(1).max(40),
  kind: z.enum(["wood", "paint"]),
  pricePerM2: z.number().min(0),
  wood: WoodParamsSchema,
});

export const MaterialCatalogSchema = z
  .strictObject({
    version: z.literal(1),
    materials: z.array(MaterialPresetSchema).min(1),
  })
  .refine(
    ({ materials }) => new Set(materials.map((material) => material.id)).size === materials.length,
    "Material ids must be unique",
  );

export type WoodParams = z.infer<typeof WoodParamsSchema>;
export type MaterialPreset = z.infer<typeof MaterialPresetSchema>;

export const MATERIAL_CATALOG = MaterialCatalogSchema.parse(catalog);
export const MATERIALS: readonly MaterialPreset[] = MATERIAL_CATALOG.materials;

export function findMaterial(materials: readonly MaterialPreset[], id: string): MaterialPreset {
  return materials.find((material) => material.id === id) ?? materials[0];
}
