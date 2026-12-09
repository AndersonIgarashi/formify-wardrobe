import { describe, expect, it } from "vitest";
import type { WardrobeConfig } from "./config";
import { BOARD_THICKNESS } from "./constants";
import { createDefaultConfig } from "./defaults";
import { buildDimensions, dimensionLength, type Dimension } from "./dimensions";
import { buildLayout } from "./layout";

const dimensionsOf = (config: WardrobeConfig, doors = true) => buildDimensions(buildLayout(config), { doors });
const ids = (dimensions: Dimension[], kind: Dimension["kind"]) =>
  dimensions.filter((dimension) => dimension.kind === kind).map((dimension) => dimension.id);

describe("buildDimensions", () => {
  it("always shows the overall size and each column's clear width", () => {
    const dimensions = dimensionsOf(createDefaultConfig());
    expect(ids(dimensions, "overall")).toEqual(["width", "height", "depth"]);
    const widths = dimensions.filter((dimension) => dimension.id.match(/^default\d:width$/));
    expect(widths.map(dimensionLength)).toEqual([776, 776, 776]);
  });

  it("measures the door instead of the compartments hidden behind it", () => {
    const fixed = ids(dimensionsOf(createDefaultConfig()), "fixed");
    expect(fixed.filter((id) => id.startsWith("default1:compartment"))).toHaveLength(4);
    expect(fixed.filter((id) => id.startsWith("default2:compartment"))).toHaveLength(0);
    expect(fixed).toContain("default2:door:0:height");
    expect(fixed).toContain("default3:door:0:height");
  });

  it("measures compartments again once doors are hidden", () => {
    const dimensions = dimensionsOf(createDefaultConfig(), false);
    const fixed = ids(dimensions, "fixed");
    expect(fixed.filter((id) => id.startsWith("default3:compartment"))).toHaveLength(5);
    expect(dimensions.some((dimension) => dimension.id.includes(":door:"))).toBe(false);
  });

  it("offers one door leaf width per column when the door is split in two", () => {
    const onDemand = ids(dimensionsOf(createDefaultConfig()), "onDemand");
    expect(onDemand).toContain("default2:door:0:width");
    expect(onDemand).not.toContain("default2:door:1:width");
  });

  it("offers nothing for a single door: the column width already says it", () => {
    const config = createDefaultConfig();
    config.dimensions.width = 1800;
    config.columns.forEach((column) => (column.width = 576));
    const onDemand = ids(dimensionsOf(config), "onDemand");
    expect(onDemand.filter((id) => id.includes(":door:"))).toHaveLength(0);
  });

  it("offers one drawer front height per column and never its width", () => {
    const onDemand = ids(dimensionsOf(createDefaultConfig()), "onDemand");
    expect(onDemand.filter((id) => id.includes(":drawer:"))).toEqual(["default2:drawer:0:front:height"]);
  });

  it("offers the base height only when there is a base", () => {
    const config = createDefaultConfig();
    expect(ids(dimensionsOf(config), "onDemand")).toContain("base:height");
    config.base = "none";
    expect(ids(dimensionsOf(config), "onDemand")).not.toContain("base:height");
  });

  it("says what each line is drawn over", () => {
    const surfaces = new Map(dimensionsOf(createDefaultConfig()).map((dimension) => [dimension.id, dimension.surface]));
    expect(surfaces.get("width")).toBe("outside");
    expect(surfaces.get("default1:width")).toBe("outside");
    expect(surfaces.get("default1:compartment:0")).toBe("carcass");
    expect(surfaces.get("default2:door:0:height")).toBe("fronts");
    expect(surfaces.get("default2:drawer:0:front:height")).toBe("fronts");
  });

  it("never offers a measure that a visible dimension already gives", () => {
    const variants: ((config: WardrobeConfig) => void)[] = [
      () => {},
      (config) => (config.base = "legs"),
      (config) => config.columns.forEach((column) => (column.drawers = 3)),
      (config) => config.columns.forEach((column) => (column.door = true)),
    ];
    for (const apply of variants) {
      const config = createDefaultConfig();
      apply(config);
      for (const doors of [true, false]) {
        const dimensions = dimensionsOf(config, doors);
        const visible = dimensions.filter((dimension) => dimension.kind !== "onDemand");
        for (const offered of dimensions.filter((dimension) => dimension.kind === "onDemand")) {
          const axis = { x: 0, y: 1, z: 2 }[offered.axis];
          const duplicate = visible.some(
            (shown) =>
              shown.axis === offered.axis &&
              (shown.columnId === null || shown.columnId === offered.columnId) &&
              Math.abs(shown.from[axis] - offered.from[axis]) <= BOARD_THICKNESS &&
              Math.abs(shown.to[axis] - offered.to[axis]) <= BOARD_THICKNESS,
          );
          expect(duplicate, offered.id).toBe(false);
        }
      }
    }
  });
});
