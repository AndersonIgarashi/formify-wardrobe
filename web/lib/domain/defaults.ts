import type { WardrobeConfig } from "./config";

export function createDefaultConfig(): WardrobeConfig {
  return {
    schemaVersion: 1,
    dimensions: { width: 2400, height: 2200, depth: 600 },
    columns: [
      { id: "default1", width: 776, interior: "shelves", shelves: 3, drawers: 0, door: false },
      { id: "default2", width: 776, interior: "hanging", shelves: 0, drawers: 2, door: true },
      { id: "default3", width: 776, interior: "shelves", shelves: 4, drawers: 0, door: true },
    ],
    base: "plinth",
    handle: "bar",
    materials: { carcass: "oak", fronts: "oak" },
  };
}
