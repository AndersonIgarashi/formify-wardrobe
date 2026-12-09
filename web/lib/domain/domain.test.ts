import { describe, expect, it } from "vitest";
import { evaluateAlerts } from "./alerts";
import { WardrobeConfigSchema, type WardrobeConfig } from "./config";
import { BOARD_THICKNESS, DEFAULT_WORKSHOP_RULES, LIMITS } from "./constants";
import { createDefaultConfig } from "./defaults";
import { buildLayout, type Board } from "./layout";
import {
  addColumn,
  distribute,
  equalizeColumns,
  removeColumn,
  resizeWidth,
  setColumnWidth,
  splitColumn,
  updateColumn,
} from "./sizing";

const isValid = (config: WardrobeConfig) => WardrobeConfigSchema.safeParse(config).success;
const widths = (config: WardrobeConfig) => config.columns.map((column) => column.width);
const alertsOf = (config: WardrobeConfig) => evaluateAlerts(config, buildLayout(config));

function formifyExample(): WardrobeConfig {
  const config = createDefaultConfig();
  [770, 785, 773].forEach((width, index) => (config.columns[index].width = width));
  return config;
}

describe("distribute", () => {
  it("returns whole millimetres that add up exactly", () => {
    const shares = distribute(1000, [785, 782]);
    expect(shares).toEqual([501, 499]);
  });

  it("never goes below the minimum", () => {
    const shares = distribute(700, [10, 1000, 1000]);
    expect(shares[0]).toBe(LIMITS.columnWidth.min);
    expect(shares.reduce((a, b) => a + b)).toBe(700);
  });
});

describe("sizing", () => {
  it("keeps the total width when one column changes, others absorb the difference", () => {
    const config = formifyExample();
    const next = setColumnWidth(config, config.columns[0].id, 1400);

    expect(next.dimensions.width).toBe(config.dimensions.width);
    expect(next.columns[0].width).toBe(1400);
    expect(isValid(next)).toBe(true);
  });

  it("rescales columns proportionally when the wardrobe is resized", () => {
    const config = setColumnWidth(createDefaultConfig(), "default1", 1200);
    const before = widths(config);
    const next = resizeWidth(config, 3000);
    const after = widths(next);

    expect(next.dimensions.width).toBe(3000);
    expect(isValid(next)).toBe(true);
    expect(after[0] / after[1]).toBeCloseTo(before[0] / before[1], 1);
  });

  it("stays valid across the whole width range", () => {
    let config = createDefaultConfig();
    for (let width = LIMITS.width.min; width <= LIMITS.width.max; width += 37) {
      config = resizeWidth(config, width);
      expect(isValid(config)).toBe(true);
    }
  });

  it("adds, splits, equalizes and removes columns without breaking the total", () => {
    let config = createDefaultConfig();
    config = addColumn(config, "default1");
    expect(config.columns).toHaveLength(4);
    expect(config.columns[1].interior).toBe(config.columns[0].interior);
    expect(isValid(config)).toBe(true);

    config = splitColumn(config, "default3");
    expect(config.columns).toHaveLength(5);
    expect(isValid(config)).toBe(true);

    config = equalizeColumns(config);
    expect(Math.max(...widths(config)) - Math.min(...widths(config))).toBeLessThanOrEqual(1);
    expect(isValid(config)).toBe(true);

    config = removeColumn(config, "default2");
    expect(config.columns).toHaveLength(4);
    expect(isValid(config)).toBe(true);
    expect(new Set(config.columns.map((column) => column.id)).size).toBe(4);
  });

  it("refuses to remove the last column", () => {
    let config = createDefaultConfig();
    config = removeColumn(removeColumn(config, "default1"), "default2");
    expect(removeColumn(config, "default3")).toBe(config);
  });
});

describe("WardrobeConfigSchema", () => {
  it("accepts the default config", () => {
    expect(isValid(createDefaultConfig())).toBe(true);
  });

  it("rejects unknown keys", () => {
    expect(isValid({ ...createDefaultConfig(), price: 0 } as WardrobeConfig)).toBe(false);
  });

  it("rejects columns that do not add up to the wardrobe width", () => {
    const config = createDefaultConfig();
    config.columns[0].width += 5;
    const result = WardrobeConfigSchema.safeParse(config);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["columns"]);
  });

  it("rejects duplicate column ids", () => {
    const config = createDefaultConfig();
    config.columns[1].id = config.columns[0].id;
    expect(isValid(config)).toBe(false);
  });
});

describe("buildLayout", () => {
  const overlap = (a: Board, b: Board) =>
    [0, 1, 2].every((axis) => a.min[axis] < b.max[axis] - 1e-6 && b.min[axis] < a.max[axis] - 1e-6);

  const variants = (): WardrobeConfig[] => {
    const base = createDefaultConfig();
    return [
      base,
      { ...base, base: "legs" },
      { ...base, base: "none", handle: "knob" },
      resizeWidth(updateColumn(base, "default1", { drawers: 5, shelves: 10, door: true }), 4000),
      resizeWidth({ ...base, dimensions: { ...base.dimensions, height: 1800, depth: 350 } }, 900),
      { ...base, columns: base.columns.map((column) => ({ ...column, door: false, drawers: 0 })) },
    ];
  };

  it("keeps every board inside the wardrobe volume with positive size", () => {
    for (const config of variants()) {
      const layout = buildLayout(config);
      for (const board of layout.boards) {
        for (const axis of [0, 1, 2]) {
          expect(board.max[axis]).toBeGreaterThan(board.min[axis]);
          expect(board.min[axis]).toBeGreaterThanOrEqual(-1e-6);
          expect(board.max[axis]).toBeLessThanOrEqual(layout.size[axis] + 1e-6);
        }
      }
    }
  });

  it("never makes two boards occupy the same space", () => {
    for (const config of variants()) {
      const { boards } = buildLayout(config);
      for (let i = 0; i < boards.length; i++) {
        for (let j = i + 1; j < boards.length; j++) {
          expect(overlap(boards[i], boards[j]), `${boards[i].id} × ${boards[j].id}`).toBe(false);
        }
      }
    }
  });

  it("gives every board and hardware item a unique id", () => {
    const layout = buildLayout(createDefaultConfig());
    const ids = [...layout.boards, ...layout.hardware].map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("lays columns out edge to edge between the side panels", () => {
    const config = formifyExample();
    const layout = buildLayout(config);
    expect(layout.columns[0].x0).toBe(BOARD_THICKNESS);
    expect(layout.columns.at(-1)!.x1).toBe(config.dimensions.width - BOARD_THICKNESS);
    layout.columns.forEach((frame, index) => {
      expect(frame.x1 - frame.x0).toBe(config.columns[index].width);
    });
  });

  it("spaces shelves evenly", () => {
    const layout = buildLayout(createDefaultConfig());
    const heights = layout.columns[2].compartments.map((c) => c.y1 - c.y0);
    expect(heights).toHaveLength(5);
    heights.forEach((height) => expect(height).toBeCloseTo(heights[0], 6));
  });

  it("uses two door leaves when one would be too wide", () => {
    const narrow = setColumnWidth(createDefaultConfig(), "default3", 500);
    expect(buildLayout(createDefaultConfig()).columns[2].doorLeaves).toBe(2);
    expect(buildLayout(narrow).columns[2].doorLeaves).toBe(1);
  });

  it("runs the grain along the height of doors and the length of shelves", () => {
    const { boards } = buildLayout(createDefaultConfig());
    expect(boards.filter((b) => b.role === "door").every((b) => b.grain === "y")).toBe(true);
    expect(boards.filter((b) => b.role === "shelf").every((b) => b.grain === "x")).toBe(true);
  });
});

describe("evaluateAlerts", () => {
  it("raises nothing for the default wardrobe", () => {
    expect(alertsOf(createDefaultConfig())).toEqual([]);
  });

  it("flags a column past the structural maximum and clears once it is split", () => {
    const wide = setColumnWidth(createDefaultConfig(), "default1", 1400);
    const alerts = alertsOf(wide);

    expect(alerts.map((alert) => alert.code)).toContain("shelf-span");
    const alert = alerts.find((a) => a.code === "shelf-span")!;
    expect(alert.columnId).toBe("default1");
    expect(alert.message).toContain(String(DEFAULT_WORKSHOP_RULES.maxShelfSpan));
    expect(alert.fix?.kind).toBe("splitColumn");

    const fixed = splitColumn(wide, "default1");
    expect(alertsOf(fixed).map((a) => a.code)).not.toContain("shelf-span");
  });

  it("clears the flag when the column is made narrower again", () => {
    const wide = setColumnWidth(createDefaultConfig(), "default1", 1400);
    const narrow = setColumnWidth(wide, "default1", 1100);
    expect(alertsOf(narrow).map((a) => a.code)).not.toContain("shelf-span");
  });

  it("flags shelves that are too close and suggests a count that fits", () => {
    const crowded = updateColumn(createDefaultConfig(), "default3", { shelves: 10, drawers: 5 });
    const alert = alertsOf(crowded).find((a) => a.code === "shelf-gap")!;
    expect(alert.fix?.kind).toBe("updateColumn");

    const fix = alert.fix as Extract<typeof alert.fix, { kind: "updateColumn" }>;
    const fixed = updateColumn(crowded, "default3", fix.patch);
    expect(alertsOf(fixed).map((a) => a.code)).not.toContain("shelf-gap");
  });

  it("flags hanging space that is too short", () => {
    const base = createDefaultConfig();
    const low = updateColumn(
      { ...base, dimensions: { ...base.dimensions, height: 1800 } },
      "default2",
      { drawers: 4 },
    );
    expect(alertsOf(low).map((a) => a.code)).toContain("hanging-height");
  });

  it("follows workshop rules passed in", () => {
    const config = createDefaultConfig();
    const strict = { ...DEFAULT_WORKSHOP_RULES, maxShelfSpan: 700 };
    const alerts = evaluateAlerts(config, buildLayout(config), strict);
    expect(alerts.filter((a) => a.code === "shelf-span")).toHaveLength(3);
  });

  it("flags a wardrobe too shallow for hangers", () => {
    const base = createDefaultConfig();
    const shallow = { ...base, dimensions: { ...base.dimensions, depth: 400 } };
    expect(alertsOf(shallow).map((a) => a.code)).toContain("hanging-depth");
  });
});
