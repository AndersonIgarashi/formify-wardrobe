export type Unit = "mm" | "cm";

export const formatLength = (mm: number, unit: Unit) =>
  unit === "mm" ? `${Math.round(mm)}` : `${(mm / 10).toFixed(1)}`;
