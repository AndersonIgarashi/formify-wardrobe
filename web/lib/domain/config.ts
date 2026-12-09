import { z } from "zod";
import { BASES, BOARD_THICKNESS, HANDLES, INTERIORS, LIMITS } from "./constants";

const intRange = (limit: { min: number; max: number }) =>
  z.int().min(limit.min).max(limit.max);

export const MaterialIdSchema = z
  .string()
  .regex(/^[a-z0-9-]{1,32}$/, "Invalid material id");

export const ColumnSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9]{4,16}$/, "Invalid column id"),
  width: intRange(LIMITS.columnWidth),
  interior: z.enum(INTERIORS),
  shelves: intRange(LIMITS.shelves),
  drawers: intRange(LIMITS.drawers),
  door: z.boolean(),
});

export const DimensionsSchema = z.strictObject({
  width: intRange(LIMITS.width),
  height: intRange(LIMITS.height),
  depth: intRange(LIMITS.depth),
});

export const WardrobeConfigSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    dimensions: DimensionsSchema,
    columns: z.array(ColumnSchema).min(LIMITS.columns.min).max(LIMITS.columns.max),
    base: z.enum(BASES),
    handle: z.enum(HANDLES),
    materials: z.strictObject({
      carcass: MaterialIdSchema,
      fronts: MaterialIdSchema,
    }),
  })
  .superRefine((config, ctx) => {
    const ids = new Set<string>();
    config.columns.forEach((column, index) => {
      if (ids.has(column.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["columns", index, "id"],
          message: `Duplicate column id "${column.id}"`,
        });
      }
      ids.add(column.id);
    });

    const panels = (config.columns.length + 1) * BOARD_THICKNESS;
    const built = config.columns.reduce((sum, column) => sum + column.width, panels);
    if (built !== config.dimensions.width) {
      ctx.addIssue({
        code: "custom",
        path: ["columns"],
        message: `Columns and panels add up to ${built} mm, but the wardrobe is ${config.dimensions.width} mm wide`,
      });
    }
  });

export type WardrobeConfig = z.infer<typeof WardrobeConfigSchema>;
export type Column = WardrobeConfig["columns"][number];
export type Dimensions = WardrobeConfig["dimensions"];
export type Interior = Column["interior"];
export type BaseType = WardrobeConfig["base"];
export type HandleType = WardrobeConfig["handle"];
export type MaterialSlot = keyof WardrobeConfig["materials"];
