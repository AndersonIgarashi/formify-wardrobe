import type { WardrobeConfig } from "./config";
import type { Board, BoardRole, Hardware, WardrobeLayout } from "./layout";
import { findMaterial, type MaterialPreset } from "./materials";

/** Prices in euros. A workshop would keep its own; these are illustrative. */
export interface PriceList {
  /** Board is bought in sheets of this size (mm), and only `sheetYield` of each ends up in parts. */
  sheet: { length: number; width: number };
  sheetYield: number;
  /** The 8 mm board of the back and the drawer bottoms. */
  backBoardPerM2: number;
  edgeBandingPerMetre: number;
  hinge: number;
  /** One pair per drawer. */
  drawerRunners: number;
  handle: { bar: number; knob: number };
  railPerMetre: number;
  leg: number;
  /** Labour (cutting, edging, assembly) and margin, as a multiple of what the materials cost. */
  markup: number;
}

export const DEFAULT_PRICE_LIST: PriceList = {
  sheet: { length: 2440, width: 1220 },
  sheetYield: 0.85,
  backBoardPerM2: 14,
  edgeBandingPerMetre: 1.2,
  hinge: 4.5,
  drawerRunners: 24,
  handle: { bar: 9, knob: 6 },
  railPerMetre: 12,
  leg: 4,
  markup: 1.8,
};

export const BACK_BOARD = "HDF";

/** One line of the cut list: identical parts, sizes in mm with `length` along the grain. */
export interface PartLine {
  key: string;
  name: string;
  material: string;
  length: number;
  width: number;
  thickness: number;
  quantity: number;
  /** m², for the whole line. */
  area: number;
  cents: number;
}

export interface HardwareLine {
  key: string;
  name: string;
  quantity: number;
  cents: number;
}

export interface SheetUse {
  material: string;
  area: number;
  sheets: number;
}

export interface Quote {
  parts: PartLine[];
  sheets: SheetUse[];
  edgeBanding: { metres: number; cents: number };
  hardware: HardwareLine[];
  boardsCents: number;
  hardwareCents: number;
  /** Boards, edge banding and hardware. */
  materialsCents: number;
  labourCents: number;
  totalCents: number;
}

const PART_NAMES: Record<BoardRole, string> = {
  side: "Side panel",
  top: "Top",
  bottom: "Bottom",
  divider: "Divider",
  plinth: "Plinth",
  back: "Back panel",
  shelf: "Shelf",
  "drawer-divider": "Fixed shelf",
  door: "Door",
  "drawer-front": "Drawer front",
  "drawer-side": "Drawer side",
  "drawer-back": "Drawer back",
  "drawer-bottom": "Drawer bottom",
};
const ROLE_ORDER = Object.keys(PART_NAMES) as BoardRole[];
const AXIS = { x: 0, y: 1, z: 2 } as const;
const FRONT_EDGE_BANDED = new Set<BoardRole>(["side", "top", "bottom", "divider", "shelf", "drawer-divider"]);
const FULLY_BANDED = new Set<BoardRole>(["door", "drawer-front"]);

const toCents = (euros: number) => Math.round(euros * 100);
const halfMillimetre = (mm: number) => Math.round(mm * 2) / 2;
const sum = <T>(items: T[], value: (item: T) => number) => items.reduce((total, item) => total + value(item), 0);

function cutSize(board: Board) {
  const extents = [0, 1, 2].map((axis) => board.max[axis] - board.min[axis]);
  const grain = AXIS[board.grain];
  const [a, b] = [0, 1, 2].filter((axis) => axis !== grain);
  const thicknessAxis = extents[a] <= extents[b] ? a : b;
  const widthAxis = thicknessAxis === a ? b : a;
  return { extents, thicknessAxis, length: extents[grain], width: extents[widthAxis], thickness: extents[thicknessAxis] };
}

/**
 * Carcass parts are banded on the edge that faces the room, fronts all round. A carcass
 * part stands in a plane that runs back to front, so its front edge is along its other axis.
 */
function bandedLength(board: Board): number {
  const { extents, thicknessAxis, length, width } = cutSize(board);
  if (FULLY_BANDED.has(board.role)) return 2 * (length + width);
  if (FRONT_EDGE_BANDED.has(board.role)) return extents[3 - thicknessAxis - AXIS.z];
  return 0;
}

function hardwareName(item: Hardware): string | null {
  switch (item.kind) {
    case "hinge":
      return "Hinge";
    case "runner":
      return "Drawer runners, pair";
    case "handle":
      return item.style === "knob" ? "Knob" : item.style === "bar" ? "Bar handle" : null;
    case "rail":
      return `Hanging rail, ${Math.round(item.length)} mm`;
    case "leg":
      return "Adjustable leg";
  }
}

function hardwareUnitPrice(item: Hardware, prices: PriceList): number {
  switch (item.kind) {
    case "hinge":
      return prices.hinge;
    case "runner":
      return prices.drawerRunners;
    case "handle":
      return item.style === "knob" ? prices.handle.knob : prices.handle.bar;
    case "rail":
      return (prices.railPerMetre * item.length) / 1000;
    case "leg":
      return prices.leg;
  }
}

/**
 * The cut list, the hardware and the price of a wardrobe, built from the same layout the 3D
 * view draws. Money is in whole cents and every total is the sum of the lines shown, so
 * the parts list always adds up to the price.
 */
export function buildQuote(
  config: WardrobeConfig,
  layout: WardrobeLayout,
  catalog: readonly MaterialPreset[],
  prices: PriceList = DEFAULT_PRICE_LIST,
): Quote {
  const materialOf = (board: Board) => {
    if (board.material === "back") return { name: BACK_BOARD, perM2: prices.backBoardPerM2 };
    const preset = findMaterial(catalog, config.materials[board.material]);
    return { name: preset.name, perM2: preset.pricePerM2 };
  };

  const groups = new Map<string, { line: PartLine; perM2: number; order: number }>();
  for (const board of layout.boards) {
    const { name: material, perM2 } = materialOf(board);
    const size = cutSize(board);
    const [length, width, thickness] = [size.length, size.width, size.thickness].map(halfMillimetre);
    const name = PART_NAMES[board.role];
    const key = `${name}|${material}|${length}|${width}|${thickness}`;
    const group = groups.get(key);
    if (group) group.line.quantity++;
    else {
      const line = { key, name, material, length, width, thickness, quantity: 1, area: 0, cents: 0 };
      groups.set(key, { line, perM2, order: ROLE_ORDER.indexOf(board.role) });
    }
  }

  const parts: PartLine[] = [...groups.values()]
    .sort((first, second) => first.order - second.order)
    .map(({ line, perM2 }) => {
      const area = (line.length * line.width * line.quantity) / 1e6;
      return { ...line, area, cents: toCents((area * perM2) / prices.sheetYield) };
    });

  const sheetArea = (prices.sheet.length * prices.sheet.width) / 1e6;
  const sheets = [...new Set(parts.map((part) => part.material))].map((material) => {
    const area = sum(parts.filter((part) => part.material === material), (part) => part.area);
    return { material, area, sheets: Math.ceil(area / prices.sheetYield / sheetArea) };
  });

  const metres = sum(layout.boards, bandedLength) / 1000;
  const edgeBanding = { metres, cents: toCents(metres * prices.edgeBandingPerMetre) };

  const hardwareLines = new Map<string, HardwareLine>();
  for (const item of layout.hardware) {
    const name = hardwareName(item);
    if (!name) continue;
    const unit = toCents(hardwareUnitPrice(item, prices));
    const line = hardwareLines.get(name);
    if (line) {
      line.quantity++;
      line.cents += unit;
    } else hardwareLines.set(name, { key: name, name, quantity: 1, cents: unit });
  }
  const hardware = [...hardwareLines.values()];

  const boardsCents = sum(parts, (part) => part.cents);
  const hardwareCents = sum(hardware, (line) => line.cents);
  const materialsCents = boardsCents + edgeBanding.cents + hardwareCents;
  const labourCents = Math.round((prices.markup - 1) * materialsCents);

  return {
    parts,
    sheets,
    edgeBanding,
    hardware,
    boardsCents,
    hardwareCents,
    materialsCents,
    labourCents,
    totalCents: materialsCents + labourCents,
  };
}
