import { BOARD_THICKNESS } from "./constants";
import type { Axis, Board, Vec3, WardrobeLayout } from "./layout";

/**
 * `overall` and `fixed` dimensions are always drawn. `onDemand` ones start collapsed and
 * the user opens them, so they are only offered where nothing visible already gives
 * that measure.
 */
export type DimensionKind = "overall" | "fixed" | "onDemand";

/** What a line is drawn over, so the viewer can pick an ink that reads against it. */
export type DimensionSurface = "outside" | "carcass" | "fronts";

export interface Dimension {
  id: string;
  kind: DimensionKind;
  surface: DimensionSurface;
  axis: Axis;
  columnId: string | null;
  from: Vec3;
  to: Vec3;
  /** Moves the drawn line away from the part it measures. */
  offset: Vec3;
  label: "on" | "beside" | "above";
}

export interface DimensionOptions {
  doors: boolean;
}

const AXIS_INDEX: Record<Axis, number> = { x: 0, y: 1, z: 2 };
const INSET = 30;
const NO_OFFSET: Vec3 = [0, 0, 0];

export const dimensionLength = ({ axis, from, to }: Dimension) =>
  Math.abs(to[AXIS_INDEX[axis]] - from[AXIS_INDEX[axis]]);

/**
 * A front overlays the carcass by up to one board thickness, so a measure within that
 * distance of a visible one at both ends reads as the same measure.
 */
function sameExtent(a: Dimension, b: Dimension): boolean {
  const i = AXIS_INDEX[a.axis];
  return (
    a.axis === b.axis &&
    Math.abs(a.from[i] - b.from[i]) <= BOARD_THICKNESS &&
    Math.abs(a.to[i] - b.to[i]) <= BOARD_THICKNESS
  );
}

const sharesScope = (visible: Dimension, candidate: Dimension) =>
  visible.columnId === null || visible.columnId === candidate.columnId;

export function buildDimensions(layout: WardrobeLayout, { doors }: DimensionOptions): Dimension[] {
  const [width, height, depth] = layout.size;
  const face = depth + 2;
  const dimensions: Dimension[] = [
    { id: "width", kind: "overall", surface: "outside", axis: "x", columnId: null, from: [0, height, depth], to: [width, height, depth], offset: [0, 110, 0], label: "on" },
    { id: "height", kind: "overall", surface: "outside", axis: "y", columnId: null, from: [0, 0, depth], to: [0, height, depth], offset: [-130, 0, 0], label: "on" },
    { id: "depth", kind: "overall", surface: "outside", axis: "z", columnId: null, from: [width, 0, 0], to: [width, 0, depth], offset: [130, 0, 0], label: "on" },
  ];

  const frontsOf = (columnId: string, role: Board["role"]) =>
    layout.boards.filter((board) => board.columnId === columnId && board.role === role);

  const heightOf = (board: Board, kind: DimensionKind): Dimension => ({
    id: `${board.id}:height`,
    kind,
    surface: "fronts",
    axis: "y",
    columnId: board.columnId,
    from: [board.min[0] + INSET, board.min[1], face],
    to: [board.min[0] + INSET, board.max[1], face],
    offset: NO_OFFSET,
    label: "beside",
  });

  const widthOf = (board: Board): Dimension => ({
    id: `${board.id}:width`,
    kind: "onDemand",
    surface: "fronts",
    axis: "x",
    columnId: board.columnId,
    from: [board.min[0], board.min[1] + INSET, face],
    to: [board.max[0], board.min[1] + INSET, face],
    offset: NO_OFFSET,
    label: "above",
  });

  const candidates: Dimension[] = [];
  const bottom = layout.boards.find((board) => board.role === "bottom");
  if (bottom && bottom.min[1] > 0) {
    const plinth = layout.boards.find((board) => board.role === "plinth");
    const x = bottom.min[0] + 2 * INSET;
    const z = (plinth ? plinth.max[2] : layout.carcassFront) + 2;
    candidates.push({
      id: "base:height",
      kind: "onDemand",
      surface: plinth ? "carcass" : "outside",
      axis: "y",
      columnId: null,
      from: [x, 0, z],
      to: [x, bottom.min[1], z],
      offset: NO_OFFSET,
      label: "beside",
    });
  }

  for (const column of layout.columns) {
    dimensions.push({
      id: `${column.id}:width`,
      kind: "fixed",
      surface: "outside",
      axis: "x",
      columnId: column.id,
      from: [column.x0, 0, depth],
      to: [column.x1, 0, depth],
      offset: [0, -70, 0],
      label: "on",
    });

    const doorLeaves = doors ? frontsOf(column.id, "door") : [];
    if (doorLeaves.length > 0) {
      dimensions.push(heightOf(doorLeaves[0], "fixed"));
    } else {
      const x = column.x0 + INSET;
      column.compartments.forEach((compartment, index) => {
        if (compartment.kind === "drawers") return;
        dimensions.push({
          id: `${column.id}:compartment:${index}`,
          kind: "fixed",
          surface: "carcass",
          axis: "y",
          columnId: column.id,
          from: [x, compartment.y0, face],
          to: [x, compartment.y1, face],
          offset: NO_OFFSET,
          label: "beside",
        });
      });
    }

    for (const front of [...doorLeaves, ...frontsOf(column.id, "drawer-front")]) {
      candidates.push(widthOf(front), heightOf(front, "onDemand"));
    }
  }

  for (const candidate of candidates) {
    const length = dimensionLength(candidate);
    const redundant = dimensions.some((shown) =>
      shown.kind === "onDemand"
        ? shown.axis === candidate.axis &&
          shown.columnId === candidate.columnId &&
          Math.abs(dimensionLength(shown) - length) < 0.5
        : sharesScope(shown, candidate) && sameExtent(shown, candidate),
    );
    if (!redundant) dimensions.push(candidate);
  }

  return dimensions;
}
