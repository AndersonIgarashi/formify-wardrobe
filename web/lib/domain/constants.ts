export const BOARD_THICKNESS = 18;
export const BACK_THICKNESS = 8;
export const FRONT_THICKNESS = 18;
export const FRONT_GAP = 2;
export const REVEAL = 3;
export const SHELF_SETBACK = 20;
export const DRAWER_HEIGHT = 200;
export const DRAWER_BOX_THICKNESS = 12;
export const DRAWER_SIDE_CLEARANCE = 13;
export const BASE_HEIGHT = 100;
export const PLINTH_SETBACK = 50;
export const HAT_SHELF_SPACE = 300;
export const RAIL_DROP = 60;
export const SINGLE_DOOR_MAX_WIDTH = 600;
export const HANDLE_LENGTH = 192;
export const HANDLE_INSET = 45;
export const HANDLE_HEIGHT = 1050;

export const LIMITS = {
  width: { min: 400, max: 4000 },
  height: { min: 1800, max: 2800 },
  depth: { min: 350, max: 700 },
  columnWidth: { min: 150, max: 3964 },
  columns: { min: 1, max: 8 },
  shelves: { min: 0, max: 10 },
  drawers: { min: 0, max: 5 },
} as const;

export const INTERIORS = ["shelves", "hanging"] as const;
export const BASES = ["plinth", "legs", "none"] as const;
export const HANDLES = ["bar", "knob", "none"] as const;

export interface WorkshopRules {
  maxShelfSpan: number;
  minColumnWidth: number;
  maxDrawerWidth: number;
  minShelfGap: number;
  minHangingHeight: number;
  minHangingDepth: number;
}

export const DEFAULT_WORKSHOP_RULES: WorkshopRules = {
  maxShelfSpan: 1200,
  minColumnWidth: 300,
  maxDrawerWidth: 1000,
  minShelfGap: 180,
  minHangingHeight: 1000,
  minHangingDepth: 550,
};
