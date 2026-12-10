import { BOARD_THICKNESS as T } from "./constants";
import type { BoardRole, WardrobeLayout } from "./layout";

/** A rectangle in wardrobe millimetres, with y up from the floor. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type FrontPartKind = "back" | "carcass" | "leg" | "front" | "door";

export interface FrontPart extends Rect {
  id: string;
  kind: FrontPartKind;
  columnId: string | null;
  hinge?: "left" | "right";
}

export interface FrontStroke {
  id: string;
  kind: "rail" | "handle";
  columnId: string | null;
  from: [number, number];
  to: [number, number];
}

export interface FrontKnob {
  id: string;
  columnId: string | null;
  at: [number, number];
}

export interface FrontColumn {
  id: string;
  index: number;
  width: number;
  /** Where a pointer picks this column: half the panel on each side belongs to it. */
  area: Rect;
  opening: Rect;
}

export interface FrontDimension {
  id: string;
  axis: "x" | "y";
  columnId: string | null;
  from: number;
  to: number;
  /** Position of the line on the other axis. An opening is measured a quarter of the way in, clear of the handles in the middle. */
  at: number;
  place: "above" | "left" | "below" | "inside";
}

export interface FrontView {
  width: number;
  height: number;
  parts: FrontPart[];
  strokes: FrontStroke[];
  knobs: FrontKnob[];
  columns: FrontColumn[];
  dimensions: FrontDimension[];
}

export interface FrontViewOptions {
  doors: boolean;
}

/** Drawer sides, backs and bottoms sit behind the fronts, so a front view leaves them out. */
const KIND_OF: Partial<Record<BoardRole, FrontPartKind>> = {
  back: "back",
  side: "carcass",
  divider: "carcass",
  top: "carcass",
  bottom: "carcass",
  plinth: "carcass",
  shelf: "carcass",
  "drawer-divider": "carcass",
  "drawer-front": "front",
  door: "door",
};

const DRAW_ORDER: FrontPartKind[] = ["back", "carcass", "leg", "front", "door"];
const LEG_RADIUS = 20;

/** The wardrobe seen straight from the front, as a workshop drawing: parts, hardware and measures. */
export function buildFrontView(layout: WardrobeLayout, { doors }: FrontViewOptions): FrontView {
  const [width, height] = layout.size;
  const parts: FrontPart[] = [];
  const strokes: FrontStroke[] = [];
  const knobs: FrontKnob[] = [];
  const shownGroups = new Set<string>();

  for (const board of layout.boards) {
    const kind = KIND_OF[board.role];
    if (!kind || (kind === "door" && !doors)) continue;
    if (board.group) shownGroups.add(board.group);
    parts.push({
      id: board.id,
      kind,
      columnId: board.columnId,
      hinge: board.hinge,
      x0: board.min[0],
      y0: board.min[1],
      x1: board.max[0],
      y1: board.max[1],
    });
  }

  const legXs = new Set<number>();
  for (const item of layout.hardware) {
    const [x, y] = item.position;
    const half = item.length / 2;

    if (item.kind === "leg" && !legXs.has(x)) {
      legXs.add(x);
      parts.push({ id: item.id, kind: "leg", columnId: null, x0: x - LEG_RADIUS, y0: y - half, x1: x + LEG_RADIUS, y1: y + half });
    } else if (item.kind === "rail") {
      strokes.push({ id: item.id, kind: "rail", columnId: item.columnId, from: [x - half, y], to: [x + half, y] });
    } else if (item.kind === "handle" && item.group && shownGroups.has(item.group)) {
      if (item.style === "knob") {
        knobs.push({ id: item.id, columnId: item.columnId, at: [x, y] });
      } else {
        const along = item.axis === "x" ? [half, 0] : [0, half];
        strokes.push({
          id: item.id,
          kind: "handle",
          columnId: item.columnId,
          from: [x - along[0], y - along[1]],
          to: [x + along[0], y + along[1]],
        });
      }
    }
  }

  parts.sort((a, b) => DRAW_ORDER.indexOf(a.kind) - DRAW_ORDER.indexOf(b.kind));

  const last = layout.columns.length - 1;
  const columns: FrontColumn[] = layout.columns.map((column) => ({
    id: column.id,
    index: column.index,
    width: column.x1 - column.x0,
    area: {
      x0: column.index === 0 ? 0 : column.x0 - T / 2,
      y0: 0,
      x1: column.index === last ? width : column.x1 + T / 2,
      y1: height,
    },
    opening: { x0: column.x0, y0: column.y0, x1: column.x1, y1: column.y1 },
  }));

  const dimensions: FrontDimension[] = [
    { id: "width", axis: "x", columnId: null, from: 0, to: width, at: height, place: "above" },
    { id: "height", axis: "y", columnId: null, from: 0, to: height, at: 0, place: "left" },
  ];
  for (const column of layout.columns) {
    dimensions.push({ id: `${column.id}:width`, axis: "x", columnId: column.id, from: column.x0, to: column.x1, at: 0, place: "below" });
    column.compartments.forEach((compartment, index) => {
      if (compartment.kind === "drawers") return;
      dimensions.push({
        id: `${column.id}:compartment:${index}`,
        axis: "y",
        columnId: column.id,
        from: compartment.y0,
        to: compartment.y1,
        at: column.x0 + (column.x1 - column.x0) / 4,
        place: "inside",
      });
    });
  }

  return { width, height, parts, strokes, knobs, columns, dimensions };
}
