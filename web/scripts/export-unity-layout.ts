import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { WardrobeConfigSchema } from "../lib/domain/config";
import { createDefaultConfig } from "../lib/domain/defaults";
import { buildLayout } from "../lib/domain/layout";

/*
 * Writes the layout of a configuration where the Unity project reads it, so both engines
 * draw the same boards with the same seeds.
 *
 *   npm run export:unity                                              the default wardrobe
 *   npm run export:unity -- http://localhost:3000/api/configurations/<id>   a saved design
 */
const TARGET = fileURLToPath(
  new URL("../../unity/FormifyWood/Assets/Formify/Data/wardrobe-layout.json", import.meta.url),
);

async function loadConfig(source: string | undefined) {
  if (!source) return createDefaultConfig();
  const response = await fetch(source);
  if (!response.ok) throw new Error(`${source} answered ${response.status}`);
  const saved: { config?: unknown } = await response.json();
  return WardrobeConfigSchema.parse(saved.config);
}

const rows = (items: object[]) => items.map((item) => `    ${JSON.stringify(item)}`).join(",\n");

async function main() {
  const config = await loadConfig(process.argv[2]);
  const layout = buildLayout(config);

  const boards = layout.boards.map(({ id, role, material, group, min, max, grain }) => ({
    id,
    role,
    material,
    group: group ?? "",
    min,
    max,
    grain,
  }));
  const hardware = layout.hardware.map(({ kind, style, group, position, axis, length }) => ({
    kind,
    style: style ?? "",
    group: group ?? "",
    position,
    axis,
    length,
  }));

  const json = [
    "{",
    `  "size": ${JSON.stringify(layout.size)},`,
    `  "materials": ${JSON.stringify(config.materials)},`,
    `  "boards": [\n${rows(boards)}\n  ],`,
    `  "hardware": [\n${rows(hardware)}\n  ]`,
    "}",
    "",
  ].join("\n");

  mkdirSync(dirname(TARGET), { recursive: true });
  writeFileSync(TARGET, json);
  console.log(`Wrote ${boards.length} boards and ${hardware.length} hardware items to ${TARGET}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
