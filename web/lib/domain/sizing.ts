import type { Column, Dimensions, WardrobeConfig } from "./config";
import { BOARD_THICKNESS, LIMITS } from "./constants";
import { createId } from "./id";

const MIN_COLUMN = LIMITS.columnWidth.min;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export const clearWidthTotal = (width: number, columnCount: number) =>
  width - (columnCount + 1) * BOARD_THICKNESS;

export const minWardrobeWidth = (columnCount: number) =>
  Math.max(
    LIMITS.width.min,
    columnCount * MIN_COLUMN + (columnCount + 1) * BOARD_THICKNESS,
  );

/**
 * Splits `total` millimetres into whole numbers proportional to `weights`,
 * never below `min`, always adding up to exactly `total`.
 */
export function distribute(total: number, weights: number[], min = MIN_COLUMN): number[] {
  const shares = new Array<number>(weights.length).fill(min);
  let free = weights.map((_, index) => index);
  let remaining = total;

  for (;;) {
    const weightSum = free.reduce((sum, index) => sum + weights[index], 0);
    const share = (index: number) =>
      weightSum > 0 ? (remaining * weights[index]) / weightSum : remaining / free.length;
    const starved = free.filter((index) => share(index) < min);
    if (starved.length === 0) {
      free.forEach((index) => (shares[index] = share(index)));
      break;
    }
    remaining -= starved.length * min;
    free = free.filter((index) => !starved.includes(index));
    if (free.length === 0) break;
  }

  const rounded = shares.map(Math.floor);
  let leftover = total - rounded.reduce((sum, value) => sum + value, 0);
  const byFraction = shares
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; leftover > 0; i = (i + 1) % byFraction.length, leftover--) {
    rounded[byFraction[i].index]++;
  }
  return rounded;
}

function withWidths(config: WardrobeConfig, columns: Column[], widths: number[]): WardrobeConfig {
  return {
    ...config,
    columns: columns.map((column, index) =>
      column.width === widths[index] ? column : { ...column, width: widths[index] },
    ),
  };
}

function uniqueColumnId(columns: Column[]): string {
  const taken = new Set(columns.map((column) => column.id));
  let id = createId();
  while (taken.has(id)) id = createId();
  return id;
}

export function resizeWidth(config: WardrobeConfig, width: number): WardrobeConfig {
  const count = config.columns.length;
  const next = clamp(Math.round(width), minWardrobeWidth(count), LIMITS.width.max);
  const widths = distribute(
    clearWidthTotal(next, count),
    config.columns.map((column) => column.width),
  );
  return {
    ...withWidths(config, config.columns, widths),
    dimensions: { ...config.dimensions, width: next },
  };
}

export function setDimension(
  config: WardrobeConfig,
  key: keyof Dimensions,
  value: number,
): WardrobeConfig {
  if (key === "width") return resizeWidth(config, value);
  const next = clamp(Math.round(value), LIMITS[key].min, LIMITS[key].max);
  return { ...config, dimensions: { ...config.dimensions, [key]: next } };
}

export function setColumnWidth(
  config: WardrobeConfig,
  columnId: string,
  width: number,
): WardrobeConfig {
  const index = config.columns.findIndex((column) => column.id === columnId);
  if (index < 0) return config;
  const count = config.columns.length;
  if (count === 1) return resizeWidth(config, width + 2 * BOARD_THICKNESS);

  const total = clearWidthTotal(config.dimensions.width, count);
  const target = clamp(Math.round(width), MIN_COLUMN, total - (count - 1) * MIN_COLUMN);
  const others = config.columns.filter((_, i) => i !== index);
  const shares = distribute(total - target, others.map((column) => column.width));
  const widths = config.columns.map((_, i) =>
    i === index ? target : shares[i < index ? i : i - 1],
  );
  return withWidths(config, config.columns, widths);
}

export function addColumn(config: WardrobeConfig, afterId?: string): WardrobeConfig {
  const count = config.columns.length + 1;
  if (count > LIMITS.columns.max) return config;
  const width = Math.max(config.dimensions.width, minWardrobeWidth(count));
  if (width > LIMITS.width.max) return config;

  const found = config.columns.findIndex((column) => column.id === afterId);
  const index = found < 0 ? config.columns.length - 1 : found;
  const average =
    config.columns.reduce((sum, column) => sum + column.width, 0) / config.columns.length;
  const added: Column = {
    ...config.columns[index],
    id: uniqueColumnId(config.columns),
    width: Math.round(average),
  };
  const columns = [
    ...config.columns.slice(0, index + 1),
    added,
    ...config.columns.slice(index + 1),
  ];
  const widths = distribute(
    clearWidthTotal(width, count),
    columns.map((column) => column.width),
  );
  return {
    ...withWidths(config, columns, widths),
    dimensions: { ...config.dimensions, width },
  };
}

export function removeColumn(config: WardrobeConfig, columnId: string): WardrobeConfig {
  if (config.columns.length <= LIMITS.columns.min) return config;
  const columns = config.columns.filter((column) => column.id !== columnId);
  if (columns.length === config.columns.length) return config;
  const widths = distribute(
    clearWidthTotal(config.dimensions.width, columns.length),
    columns.map((column) => column.width),
  );
  return withWidths(config, columns, widths);
}

export function splitColumn(config: WardrobeConfig, columnId: string): WardrobeConfig {
  const index = config.columns.findIndex((column) => column.id === columnId);
  if (index < 0 || config.columns.length >= LIMITS.columns.max) return config;
  const column = config.columns[index];
  const left = Math.floor((column.width - BOARD_THICKNESS) / 2);
  const right = column.width - BOARD_THICKNESS - left;
  if (left < MIN_COLUMN) return config;
  return {
    ...config,
    columns: [
      ...config.columns.slice(0, index),
      { ...column, width: left },
      { ...column, id: uniqueColumnId(config.columns), width: right },
      ...config.columns.slice(index + 1),
    ],
  };
}

export function equalizeColumns(config: WardrobeConfig): WardrobeConfig {
  const count = config.columns.length;
  const widths = distribute(
    clearWidthTotal(config.dimensions.width, count),
    config.columns.map(() => 1),
  );
  return withWidths(config, config.columns, widths);
}

export type ColumnPatch = Partial<Pick<Column, "interior" | "shelves" | "drawers" | "door">>;

export function updateColumn(
  config: WardrobeConfig,
  columnId: string,
  patch: ColumnPatch,
): WardrobeConfig {
  return {
    ...config,
    columns: config.columns.map((column) => {
      if (column.id !== columnId) return column;
      const next = { ...column, ...patch };
      next.shelves = clamp(Math.round(next.shelves), LIMITS.shelves.min, LIMITS.shelves.max);
      next.drawers = clamp(Math.round(next.drawers), LIMITS.drawers.min, LIMITS.drawers.max);
      return next;
    }),
  };
}
