import { BOARD_THICKNESS } from "./constants";
import type { ColumnFrame, Vec3, WardrobeLayout } from "./layout";

export interface Box {
  min: Vec3;
  max: Vec3;
}

/** `origin` is in wardrobe space, in millimetres. `direction` does not need to be normalised. */
export interface Ray {
  origin: Vec3;
  direction: Vec3;
}

export interface PickOptions {
  doors: boolean;
}

/**
 * The slice of the wardrobe that belongs to a column: neighbours meet in the middle of the
 * divider between them and the outer columns take the side panels, so the slices tile the
 * whole width.
 */
export function columnCell(layout: WardrobeLayout, column: ColumnFrame): Box {
  const [width, height, depth] = layout.size;
  const last = column.index === layout.columns.length - 1;
  return {
    min: [column.index === 0 ? 0 : column.x0 - BOARD_THICKNESS / 2, 0, 0],
    max: [last ? width : column.x1 + BOARD_THICKNESS / 2, height, depth],
  };
}

export function columnAt(layout: WardrobeLayout, x: number): ColumnFrame | null {
  const inside = layout.columns.find((column) => x < columnCell(layout, column).max[0]);
  return inside ?? layout.columns.at(-1) ?? null;
}

/** How far along the ray it enters the box, in multiples of `direction`, or null when it misses. */
function entry({ origin, direction }: Ray, { min, max }: Box): number | null {
  let near = 0;
  let far = Infinity;
  for (let axis = 0; axis < 3; axis++) {
    if (direction[axis] === 0) {
      if (origin[axis] < min[axis] || origin[axis] > max[axis]) return null;
      continue;
    }
    const a = (min[axis] - origin[axis]) / direction[axis];
    const b = (max[axis] - origin[axis]) / direction[axis];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return null;
  }
  return near;
}

/**
 * The column under a ray: the first board it reaches decides, and where it lands on that
 * board says which column's slice it is in. Doors that are switched off are not there to hit.
 */
export function pickColumn(layout: WardrobeLayout, ray: Ray, { doors }: PickOptions): string | null {
  let nearest = Infinity;
  for (const board of layout.boards) {
    if (!doors && board.role === "door") continue;
    const distance = entry(ray, board);
    if (distance !== null && distance < nearest) nearest = distance;
  }
  if (nearest === Infinity) return null;
  return columnAt(layout, ray.origin[0] + ray.direction[0] * nearest)?.id ?? null;
}
