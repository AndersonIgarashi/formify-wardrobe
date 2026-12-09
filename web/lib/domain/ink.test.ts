import { describe, expect, it } from "vitest";
import { inkFor, type Ink } from "./ink";
import { findMaterial, MATERIALS } from "./materials";

const inkOf = (id: string): Ink => {
  const { wood } = findMaterial(MATERIALS, id);
  return inkFor(wood.colorLight, wood.colorDark);
};

describe("inkFor", () => {
  it("uses the dark ink on light surfaces and the light ink on dark ones", () => {
    expect(inkFor("#ffffff", "#ffffff").tone).toBe("dark");
    expect(inkFor("#17191c", "#17191c").tone).toBe("light");
    expect(Object.fromEntries(MATERIALS.map((material) => [material.id, inkOf(material.id).tone]))).toEqual({
      oak: "dark",
      walnut: "light",
      ash: "dark",
      cherry: "light",
      "smoked-oak": "light",
      white: "dark",
      graphite: "light",
    });
  });

  it("adds the outline only where part of the surface swallows the ink", () => {
    expect(MATERIALS.filter((material) => inkOf(material.id).outline)).toEqual([]);
    expect(inkFor("#e8d8b8", "#5a3a22")).toEqual({ tone: "dark", outline: true });
  });

  it("needs no outline on a flat colour, whatever its tone", () => {
    for (const grey of ["#000000", "#404040", "#808080", "#c0c0c0", "#ffffff"]) {
      expect(inkFor(grey, grey).outline, grey).toBe(false);
    }
  });
});
