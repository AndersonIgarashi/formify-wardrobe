import type { HandleType, WardrobeConfig } from "./config";
import {
  BACK_THICKNESS,
  BASE_HEIGHT,
  BOARD_THICKNESS as T,
  DRAWER_BOX_THICKNESS,
  DRAWER_HEIGHT,
  DRAWER_SIDE_CLEARANCE,
  FRONT_GAP,
  FRONT_THICKNESS,
  HANDLE_HEIGHT,
  HANDLE_INSET,
  HANDLE_LENGTH,
  HAT_SHELF_SPACE,
  PLINTH_SETBACK,
  RAIL_DROP,
  REVEAL,
  SHELF_SETBACK,
  SINGLE_DOOR_MAX_WIDTH,
} from "./constants";

export type Axis = "x" | "y" | "z";
export type Vec3 = [number, number, number];

export type BoardRole =
  | "side"
  | "divider"
  | "top"
  | "bottom"
  | "back"
  | "plinth"
  | "shelf"
  | "drawer-divider"
  | "door"
  | "drawer-front"
  | "drawer-side"
  | "drawer-back"
  | "drawer-bottom";

export type BoardMaterial = "carcass" | "fronts" | "back";

/**
 * A rectangular panel in wardrobe space, in millimetres.
 * Origin is the bottom-left-back corner: x runs left to right, y up, z back to front.
 */
export interface Board {
  id: string;
  role: BoardRole;
  material: BoardMaterial;
  columnId: string | null;
  group: string | null;
  min: Vec3;
  max: Vec3;
  grain: Axis;
  hinge?: "left" | "right";
}

export type HardwareKind = "handle" | "rail" | "leg" | "hinge" | "runner";

export interface Hardware {
  id: string;
  kind: HardwareKind;
  columnId: string | null;
  group: string | null;
  position: Vec3;
  axis: Axis;
  length: number;
  style?: HandleType;
}

export interface Compartment {
  kind: "shelf" | "hanging" | "drawers";
  y0: number;
  y1: number;
}

export interface ColumnFrame {
  id: string;
  index: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  spaceY0: number;
  compartments: Compartment[];
  doorLeaves: number;
}

export interface WardrobeLayout {
  size: Vec3;
  carcassFront: number;
  boards: Board[];
  hardware: Hardware[];
  columns: ColumnFrame[];
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const hingesFor = (doorHeight: number) =>
  doorHeight <= 900 ? 2 : doorHeight <= 1600 ? 3 : doorHeight <= 2100 ? 4 : 5;

export function buildLayout(config: WardrobeConfig): WardrobeLayout {
  const { width: W, height: H, depth: D } = config.dimensions;
  const boards: Board[] = [];
  const hardware: Hardware[] = [];
  const columns: ColumnFrame[] = [];

  const baseHeight = config.base === "none" ? 0 : BASE_HEIGHT;
  const hasFronts = config.columns.some((column) => column.door || column.drawers > 0);
  const zBack = BACK_THICKNESS;
  const zFront = D - (hasFronts ? FRONT_THICKNESS + FRONT_GAP : 0);
  const zFace = D - FRONT_THICKNESS;
  const innerY0 = baseHeight + T;
  const innerY1 = H - T;

  const addBoard = (
    board: Pick<Board, "id" | "role" | "material" | "min" | "max" | "grain"> &
      Partial<Pick<Board, "columnId" | "group" | "hinge">>,
  ) => boards.push({ columnId: null, group: null, ...board });

  const addHardware = (
    item: Pick<Hardware, "id" | "kind" | "position"> & Partial<Omit<Hardware, "id" | "kind" | "position">>,
  ) => hardware.push({ columnId: null, group: null, axis: "y", length: 0, ...item });

  const addHandle = (id: string, columnId: string, group: string, position: Vec3, axis: Axis, span: number) => {
    if (config.handle === "none") return;
    addHardware({
      id,
      kind: "handle",
      columnId,
      group,
      position,
      axis,
      length: Math.min(HANDLE_LENGTH, span - 2 * HANDLE_INSET),
      style: config.handle,
    });
  };

  const sideY0 = config.base === "plinth" ? 0 : baseHeight;
  addBoard({ id: "back", role: "back", material: "back", min: [0, baseHeight, 0], max: [W, H, zBack], grain: "y" });
  addBoard({ id: "side-left", role: "side", material: "carcass", min: [0, sideY0, zBack], max: [T, H, zFront], grain: "y" });
  addBoard({ id: "side-right", role: "side", material: "carcass", min: [W - T, sideY0, zBack], max: [W, H, zFront], grain: "y" });
  addBoard({ id: "bottom", role: "bottom", material: "carcass", min: [T, baseHeight, zBack], max: [W - T, innerY0, zFront], grain: "x" });
  addBoard({ id: "top", role: "top", material: "carcass", min: [T, innerY1, zBack], max: [W - T, H, zFront], grain: "x" });

  if (config.base === "plinth") {
    const z1 = zFront - PLINTH_SETBACK;
    addBoard({ id: "plinth", role: "plinth", material: "carcass", min: [T, 0, z1 - T], max: [W - T, baseHeight, z1], grain: "x" });
  }

  const legXs: number[] = [T / 2];
  let x = T;

  config.columns.forEach((column, index) => {
    const id = column.id;
    const last = index === config.columns.length - 1;
    const x0 = x;
    const x1 = x + column.width;
    x = x1 + T;
    legXs.push(last ? W - T / 2 : x1 + T / 2);

    if (!last) {
      addBoard({ id: `${id}:divider`, role: "divider", material: "carcass", columnId: id, min: [x1, innerY0, zBack], max: [x1 + T, innerY1, zFront], grain: "y" });
    }

    const faceX0 = (index === 0 ? 0 : x0 - T / 2) + REVEAL / 2;
    const faceX1 = (last ? W : x1 + T / 2) - REVEAL / 2;
    const faceY0 = baseHeight + REVEAL / 2;
    const faceY1 = H - REVEAL / 2;
    const compartments: Compartment[] = [];

    let spaceY0 = innerY0;
    let doorY0 = faceY0;

    if (column.drawers > 0) {
      const zoneTop = innerY0 + column.drawers * DRAWER_HEIGHT;
      addBoard({ id: `${id}:drawer-divider`, role: "drawer-divider", material: "carcass", columnId: id, min: [x0, zoneTop, zBack], max: [x1, zoneTop + T, zFront], grain: "x" });
      compartments.push({ kind: "drawers", y0: innerY0, y1: zoneTop });
      spaceY0 = zoneTop + T;
      doorY0 = zoneTop + T / 2 + REVEAL / 2;

      const frontsTop = zoneTop + T / 2 - REVEAL / 2;
      const frontHeight = (frontsTop - faceY0 - (column.drawers - 1) * REVEAL) / column.drawers;

      for (let j = 0; j < column.drawers; j++) {
        const group = `${id}:drawer:${j}`;
        const frontY0 = faceY0 + j * (frontHeight + REVEAL);
        addBoard({ id: `${group}:front`, role: "drawer-front", material: "fronts", columnId: id, group, min: [faceX0, frontY0, zFace], max: [faceX1, frontY0 + frontHeight, D], grain: "x" });

        const bx0 = x0 + DRAWER_SIDE_CLEARANCE;
        const bx1 = x1 - DRAWER_SIDE_CLEARANCE;
        const by0 = innerY0 + j * DRAWER_HEIGHT + 20;
        const by1 = innerY0 + (j + 1) * DRAWER_HEIGHT - 30;
        const bz0 = zBack + 20;
        const t = DRAWER_BOX_THICKNESS;
        addBoard({ id: `${group}:side-left`, role: "drawer-side", material: "carcass", columnId: id, group, min: [bx0, by0, bz0], max: [bx0 + t, by1, zFace], grain: "z" });
        addBoard({ id: `${group}:side-right`, role: "drawer-side", material: "carcass", columnId: id, group, min: [bx1 - t, by0, bz0], max: [bx1, by1, zFace], grain: "z" });
        addBoard({ id: `${group}:back`, role: "drawer-back", material: "carcass", columnId: id, group, min: [bx0 + t, by0, bz0], max: [bx1 - t, by1, bz0 + t], grain: "x" });
        addBoard({ id: `${group}:bottom`, role: "drawer-bottom", material: "back", columnId: id, group, min: [bx0 + t, by0, bz0 + t], max: [bx1 - t, by0 + BACK_THICKNESS, zFace], grain: "x" });

        addHardware({ id: `${group}:runners`, kind: "runner", columnId: id, group, position: [(x0 + x1) / 2, by0, (bz0 + zFace) / 2], axis: "z", length: zFace - bz0 });
        addHandle(`${group}:handle`, id, group, [(faceX0 + faceX1) / 2, frontY0 + frontHeight / 2, D], "x", faceX1 - faceX0);
      }
    }

    let doorLeaves = 0;
    if (column.door) {
      const doorWidth = faceX1 - faceX0;
      doorLeaves = doorWidth > SINGLE_DOOR_MAX_WIDTH ? 2 : 1;
      const leafWidth = (doorWidth - (doorLeaves - 1) * REVEAL) / doorLeaves;

      for (let leaf = 0; leaf < doorLeaves; leaf++) {
        const group = `${id}:door:${leaf}`;
        const leafX0 = faceX0 + leaf * (leafWidth + REVEAL);
        const hinge =
          doorLeaves === 2
            ? leaf === 0 ? "left" : "right"
            : (x0 + x1) / 2 < W / 2 ? "left" : "right";
        addBoard({ id: group, role: "door", material: "fronts", columnId: id, group, hinge, min: [leafX0, doorY0, zFace], max: [leafX0 + leafWidth, faceY1, D], grain: "y" });

        const handleX = hinge === "left" ? leafX0 + leafWidth - HANDLE_INSET : leafX0 + HANDLE_INSET;
        const handleY = clamp(HANDLE_HEIGHT, doorY0 + HANDLE_LENGTH, faceY1 - HANDLE_LENGTH);
        addHandle(`${group}:handle`, id, group, [handleX, handleY, D], "y", faceY1 - doorY0);

        const hingeX = hinge === "left" ? leafX0 : leafX0 + leafWidth;
        const hingeCount = hingesFor(faceY1 - doorY0);
        for (let h = 0; h < hingeCount; h++) {
          const hingeY = doorY0 + 100 + (h * (faceY1 - doorY0 - 200)) / (hingeCount - 1);
          addHardware({ id: `${group}:hinge:${h}`, kind: "hinge", columnId: id, group, position: [hingeX, hingeY, zFront] });
        }
      }
    }

    const shelfZ1 = zFront - SHELF_SETBACK;
    if (column.interior === "shelves") {
      const gap = (innerY1 - spaceY0 - column.shelves * T) / (column.shelves + 1);
      let y = spaceY0;
      for (let j = 0; j <= column.shelves; j++) {
        const top = y + gap;
        compartments.push({ kind: "shelf", y0: y, y1: top });
        if (j < column.shelves) {
          addBoard({ id: `${id}:shelf:${j}`, role: "shelf", material: "carcass", columnId: id, min: [x0, top, zBack], max: [x1, top + T, shelfZ1], grain: "x" });
        }
        y = top + T;
      }
    } else {
      const hatY = innerY1 - HAT_SHELF_SPACE - T;
      addBoard({ id: `${id}:hat-shelf`, role: "shelf", material: "carcass", columnId: id, min: [x0, hatY, zBack], max: [x1, hatY + T, shelfZ1], grain: "x" });
      compartments.push({ kind: "hanging", y0: spaceY0, y1: hatY });
      compartments.push({ kind: "shelf", y0: hatY + T, y1: innerY1 });
      addHardware({ id: `${id}:rail`, kind: "rail", columnId: id, position: [(x0 + x1) / 2, hatY - RAIL_DROP, (zBack + zFront) / 2], axis: "x", length: column.width });
    }

    columns.push({ id, index, x0, x1, y0: innerY0, y1: innerY1, spaceY0, compartments, doorLeaves });
  });

  if (config.base === "legs") {
    legXs.forEach((legX, index) => {
      for (const [row, legZ] of [zBack + 40, zFront - 40].entries()) {
        addHardware({ id: `leg:${index}:${row}`, kind: "leg", position: [legX, baseHeight / 2, legZ], axis: "y", length: baseHeight });
      }
    });
  }

  return { size: [W, H, D], carcassFront: zFront, boards, hardware, columns };
}
