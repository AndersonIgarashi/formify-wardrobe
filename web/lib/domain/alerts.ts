import type { WardrobeConfig } from "./config";
import {
  BOARD_THICKNESS,
  DEFAULT_WORKSHOP_RULES,
  DRAWER_HEIGHT,
  HAT_SHELF_SPACE,
  type WorkshopRules,
} from "./constants";
import type { WardrobeLayout } from "./layout";
import type { ColumnPatch } from "./sizing";

export type AlertFix =
  | { kind: "splitColumn"; columnId: string; label: string }
  | { kind: "updateColumn"; columnId: string; patch: ColumnPatch; label: string }
  | { kind: "setDepth"; depth: number; label: string };

export type AlertCode =
  | "shelf-span"
  | "column-narrow"
  | "drawer-wide"
  | "shelf-gap"
  | "hanging-height"
  | "hanging-depth";

export interface Alert {
  id: string;
  code: AlertCode;
  columnId: string | null;
  message: string;
  fix?: AlertFix;
}

export function evaluateAlerts(
  config: WardrobeConfig,
  layout: WardrobeLayout,
  rules: WorkshopRules = DEFAULT_WORKSHOP_RULES,
): Alert[] {
  const alerts: Alert[] = [];

  config.columns.forEach((column, index) => {
    const frame = layout.columns[index];
    const name = `Column ${index + 1}`;
    const add = (code: AlertCode, message: string, fix?: AlertFix) =>
      alerts.push({ id: `${code}:${column.id}`, code, columnId: column.id, message, fix });

    if (column.width > rules.maxShelfSpan) {
      add(
        "shelf-span",
        `${name} is ${column.width} mm wide, past the ${rules.maxShelfSpan} mm structural maximum. Shelves this long will sag.`,
        { kind: "splitColumn", columnId: column.id, label: "Split in two" },
      );
    } else if (column.drawers > 0 && column.width > rules.maxDrawerWidth) {
      add(
        "drawer-wide",
        `${name} has drawers ${column.width} mm wide. Runners are rated up to ${rules.maxDrawerWidth} mm.`,
        { kind: "updateColumn", columnId: column.id, patch: { drawers: 0 }, label: "Remove drawers" },
      );
    }

    if (column.width < rules.minColumnWidth) {
      add(
        "column-narrow",
        `${name} is only ${column.width} mm wide. Below ${rules.minColumnWidth} mm it is hard to reach inside.`,
      );
    }

    const space = frame.y1 - frame.spaceY0;

    if (column.interior === "shelves" && column.shelves > 0) {
      const gap = (space - column.shelves * BOARD_THICKNESS) / (column.shelves + 1);
      if (gap < rules.minShelfGap) {
        const fit = Math.max(
          0,
          Math.floor((space - rules.minShelfGap) / (BOARD_THICKNESS + rules.minShelfGap)),
        );
        add(
          "shelf-gap",
          `${name} has shelves ${Math.round(gap)} mm apart. The minimum usable gap is ${rules.minShelfGap} mm.`,
          { kind: "updateColumn", columnId: column.id, patch: { shelves: fit }, label: `Use ${fit} shelves` },
        );
      }
    }

    if (column.interior === "hanging") {
      const hanging = space - HAT_SHELF_SPACE - BOARD_THICKNESS;
      if (hanging < rules.minHangingHeight) {
        let drawers = column.drawers;
        while (drawers > 0 && hanging + (column.drawers - drawers) * DRAWER_HEIGHT < rules.minHangingHeight) {
          drawers--;
        }
        add(
          "hanging-height",
          `${name} leaves ${Math.round(hanging)} mm for hanging clothes. At least ${rules.minHangingHeight} mm is needed.`,
          drawers < column.drawers
            ? { kind: "updateColumn", columnId: column.id, patch: { drawers }, label: `Use ${drawers} drawers` }
            : undefined,
        );
      }
    }
  });

  if (
    config.dimensions.depth < rules.minHangingDepth &&
    config.columns.some((column) => column.interior === "hanging")
  ) {
    alerts.push({
      id: "hanging-depth",
      code: "hanging-depth",
      columnId: null,
      message: `Hangers need ${rules.minHangingDepth} mm of depth. This wardrobe is ${config.dimensions.depth} mm deep.`,
      fix: { kind: "setDepth", depth: rules.minHangingDepth, label: `Set depth to ${rules.minHangingDepth} mm` },
    });
  }

  return alerts;
}
