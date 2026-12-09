import { describe, expect, it } from "vitest";
import { BOARD_THICKNESS } from "./constants";
import { createDefaultConfig } from "./defaults";
import { buildLayout } from "./layout";
import { columnAt, columnCell, pickColumn, type Ray } from "./picking";

const layout = buildLayout(createDefaultConfig());
const [width, height, depth] = layout.size;
const [first, middle, last] = layout.columns;

const fromFront = (x: number, y = height / 2): Ray => ({ origin: [x, y, depth + 3000], direction: [0, 0, -1] });
const pick = (ray: Ray, doors = true) => pickColumn(layout, ray, { doors });

describe("columnCell", () => {
  it("tiles the wardrobe width, meeting in the middle of each divider", () => {
    const cells = layout.columns.map((column) => columnCell(layout, column));
    expect(cells[0].min).toEqual([0, 0, 0]);
    expect(cells[0].max[0]).toBe(first.x1 + BOARD_THICKNESS / 2);
    expect(cells[1].min[0]).toBe(cells[0].max[0]);
    expect(cells[2].min[0]).toBe(cells[1].max[0]);
    expect(cells[2].max).toEqual([width, height, depth]);
  });

  it("holds every front of its column", () => {
    for (const board of layout.boards.filter((board) => board.role === "door" || board.role === "drawer-front")) {
      const column = layout.columns.find((frame) => frame.id === board.columnId)!;
      const cell = columnCell(layout, column);
      expect(board.min[0]).toBeGreaterThan(cell.min[0]);
      expect(board.max[0]).toBeLessThan(cell.max[0]);
    }
  });
});

describe("columnAt", () => {
  it("gives what lies outside the wardrobe to the nearest outer column", () => {
    expect(columnAt(layout, -50)?.id).toBe(first.id);
    expect(columnAt(layout, width + 50)?.id).toBe(last.id);
  });
});

describe("pickColumn", () => {
  it("picks the column the ray lands on, with doors and without them", () => {
    for (const column of layout.columns) {
      const ray = fromFront((column.x0 + column.x1) / 2);
      expect(pick(ray)).toBe(column.id);
      expect(pick(ray, false)).toBe(column.id);
    }
  });

  it("splits a divider between the columns on either side of it", () => {
    expect(pick(fromFront(first.x1 + 4), false)).toBe(first.id);
    expect(pick(fromFront(first.x1 + BOARD_THICKNESS - 4), false)).toBe(middle.id);
  });

  it("picks an outer column through its side panel", () => {
    const y = height / 2;
    const z = depth / 2;
    expect(pick({ origin: [-3000, y, z], direction: [1, 0, 0] })).toBe(first.id);
    expect(pick({ origin: [width + 3000, y, z], direction: [-1, 0, 0] })).toBe(last.id);
  });

  it("stops at the first board the ray reaches", () => {
    const acrossTheFront: Ray = { origin: [width + 3000, height / 2, depth + 1500], direction: [-2, 0, -1] };
    const back = layout.boards.find((board) => board.role === "back")!;
    const reachesTheBackAt = acrossTheFront.origin[0] - 2 * (acrossTheFront.origin[2] - back.max[2]);
    expect(columnAt(layout, reachesTheBackAt)?.id).toBe(middle.id);
    expect(pick(acrossTheFront)).toBe(last.id);
    expect(pick(acrossTheFront, false)).toBe(last.id);
  });

  it("does not hit a door that is switched off", () => {
    const door = layout.boards.find((board) => board.role === "door" && board.columnId === last.id)!;
    const alongTheDoor: Ray = {
      origin: [width + 3000, height - 300, (door.min[2] + door.max[2]) / 2],
      direction: [-1, 0, 0],
    };
    expect(pick(alongTheDoor)).toBe(last.id);
    expect(pick(alongTheDoor, false)).toBeNull();
  });

  it("returns nothing when the ray misses the wardrobe or points away from it", () => {
    expect(pick(fromFront(width / 2, height + 200))).toBeNull();
    expect(pick({ origin: [width / 2, height / 2, depth + 3000], direction: [0, 0, 1] })).toBeNull();
  });
});
