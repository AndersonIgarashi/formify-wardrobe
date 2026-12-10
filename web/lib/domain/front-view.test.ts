import { describe, expect, it } from "vitest";
import type { WardrobeConfig } from "./config";
import { createDefaultConfig } from "./defaults";
import { buildFrontView, type FrontView } from "./front-view";
import { buildLayout } from "./layout";

const viewOf = (config: WardrobeConfig, doors = true) => buildFrontView(buildLayout(config), { doors });
const partIds = (view: FrontView, kind: string) =>
  view.parts.filter((part) => part.kind === kind).map((part) => part.id);

describe("buildFrontView", () => {
  it("draws the carcass and the fronts but not the drawer boxes behind them", () => {
    const view = viewOf(createDefaultConfig());
    expect(partIds(view, "back")).toEqual(["back"]);
    expect(partIds(view, "carcass")).toContain("plinth");
    expect(partIds(view, "front")).toEqual(["default2:drawer:0:front", "default2:drawer:1:front"]);
    expect(partIds(view, "door")).toEqual(["default2:door:0", "default2:door:1", "default3:door:0", "default3:door:1"]);
    expect(view.parts.some((part) => part.id.includes(":side-left") && part.id.includes("drawer"))).toBe(false);
  });

  it("draws the back first and the doors last", () => {
    const kinds = viewOf(createDefaultConfig()).parts.map((part) => part.kind);
    expect(kinds[0]).toBe("back");
    expect(kinds.at(-1)).toBe("door");
    expect(kinds.indexOf("front")).toBeGreaterThan(kinds.lastIndexOf("carcass"));
  });

  it("keeps the side each door hangs on", () => {
    const doors = viewOf(createDefaultConfig()).parts.filter((part) => part.kind === "door");
    expect(doors.map((door) => door.hinge)).toEqual(["left", "right", "left", "right"]);
  });

  it("leaves out the doors and their handles when doors are hidden", () => {
    const view = viewOf(createDefaultConfig(), false);
    expect(partIds(view, "door")).toEqual([]);
    const handles = view.strokes.filter((stroke) => stroke.kind === "handle").map((stroke) => stroke.id);
    expect(handles).toEqual(["default2:drawer:0:handle", "default2:drawer:1:handle"]);
  });

  it("draws bar handles along their axis and knobs as points", () => {
    const bars = viewOf(createDefaultConfig()).strokes.filter((stroke) => stroke.kind === "handle");
    const drawer = bars.find((stroke) => stroke.id === "default2:drawer:0:handle")!;
    const door = bars.find((stroke) => stroke.id === "default2:door:0:handle")!;
    expect(drawer.from[1]).toBe(drawer.to[1]);
    expect(door.from[0]).toBe(door.to[0]);

    const knobs = viewOf({ ...createDefaultConfig(), handle: "knob" });
    expect(knobs.knobs).toHaveLength(6);
    expect(knobs.strokes.some((stroke) => stroke.kind === "handle")).toBe(false);
  });

  it("draws the hanging rail across its column", () => {
    const rail = viewOf(createDefaultConfig()).strokes.find((stroke) => stroke.kind === "rail")!;
    expect(rail.to[0] - rail.from[0]).toBe(776);
  });

  it("draws one leg for each position along the width", () => {
    const view = viewOf({ ...createDefaultConfig(), base: "legs" });
    expect(partIds(view, "leg")).toHaveLength(4);
    expect(partIds(view, "carcass")).not.toContain("plinth");
  });

  it("splits the whole width between the columns for picking", () => {
    const { columns, width } = viewOf(createDefaultConfig());
    expect(columns[0].area.x0).toBe(0);
    expect(columns.at(-1)!.area.x1).toBe(width);
    columns.slice(1).forEach((column, index) => expect(column.area.x0).toBe(columns[index].area.x1));
    expect(columns.map((column) => column.width)).toEqual([776, 776, 776]);
  });

  it("measures the overall size, each column and every opening but the drawers", () => {
    const ids = viewOf(createDefaultConfig()).dimensions.map((dimension) => dimension.id);
    expect(ids.slice(0, 2)).toEqual(["width", "height"]);
    expect(ids.filter((id) => id.endsWith(":width"))).toEqual(["default1:width", "default2:width", "default3:width"]);
    expect(ids.filter((id) => id.startsWith("default1:compartment"))).toHaveLength(4);
    expect(ids.filter((id) => id.startsWith("default2:compartment"))).toEqual(["default2:compartment:1", "default2:compartment:2"]);
    expect(ids.filter((id) => id.startsWith("default3:compartment"))).toHaveLength(5);
  });
});
