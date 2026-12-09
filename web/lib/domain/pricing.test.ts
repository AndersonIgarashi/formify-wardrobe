import { describe, expect, it } from "vitest";
import type { WardrobeConfig } from "./config";
import { createDefaultConfig } from "./defaults";
import { buildLayout } from "./layout";
import { findMaterial, MATERIALS } from "./materials";
import { BACK_BOARD, buildQuote, DEFAULT_PRICE_LIST, type Quote } from "./pricing";

const quoteOf = (config: WardrobeConfig) => buildQuote(config, buildLayout(config), MATERIALS);
const withChange = (change: (config: WardrobeConfig) => void) => {
  const config = createDefaultConfig();
  change(config);
  return config;
};
const part = (quote: Quote, name: string) => quote.parts.filter((line) => line.name === name);
const hardware = (quote: Quote, name: string) => quote.hardware.find((line) => line.name === name);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

describe("buildQuote", () => {
  const config = createDefaultConfig();
  const layout = buildLayout(config);
  const quote = buildQuote(config, layout, MATERIALS);

  it("puts every board of the layout on the cut list exactly once", () => {
    expect(sum(quote.parts.map((line) => line.quantity))).toBe(layout.boards.length);
  });

  it("cuts each part to its real size, with the length along the grain", () => {
    expect(part(quote, "Side panel")).toEqual([
      expect.objectContaining({ material: "Natural Oak", length: 2200, width: 572, thickness: 18, quantity: 2 }),
    ]);
    const [back] = part(quote, "Back panel");
    expect(back).toMatchObject({ material: BACK_BOARD, length: 2100, width: 2400, thickness: 8 });
    expect(part(quote, "Drawer bottom").every((line) => line.material === BACK_BOARD)).toBe(true);
  });

  it("adds up to the total in whole cents, line by line", () => {
    const all = [
      ...quote.parts.map((line) => line.cents),
      quote.edgeBanding.cents,
      ...quote.hardware.map((line) => line.cents),
      quote.labourCents,
    ];
    expect(all.every(Number.isInteger)).toBe(true);
    expect(quote.boardsCents).toBe(sum(quote.parts.map((line) => line.cents)));
    expect(quote.materialsCents).toBe(quote.boardsCents + quote.edgeBanding.cents + quote.hardwareCents);
    expect(quote.totalCents).toBe(sum(all));
    expect(quote.labourCents).toBe(Math.round((DEFAULT_PRICE_LIST.markup - 1) * quote.materialsCents));
  });

  it("prices board by area, allowing for what is lost cutting the sheets", () => {
    const [sides] = part(quote, "Side panel");
    const oak = findMaterial(MATERIALS, "oak").pricePerM2;
    expect(sides.area).toBeCloseTo((2 * 2200 * 572) / 1e6);
    expect(sides.cents).toBe(Math.round((sides.area * oak * 100) / DEFAULT_PRICE_LIST.sheetYield));

    const [oakUse] = quote.sheets;
    const sheet = (2440 * 1220) / 1e6;
    expect(oakUse.material).toBe("Natural Oak");
    expect(oakUse.sheets).toBe(Math.ceil(oakUse.area / DEFAULT_PRICE_LIST.sheetYield / sheet));
  });

  it("charges the fronts at the fronts material and leaves the carcass alone", () => {
    const walnut = quoteOf(withChange((c) => (c.materials.fronts = "walnut")));
    const [oakDoor] = part(quote, "Door");
    const [walnutDoor] = part(walnut, "Door");
    expect(walnutDoor.material).toBe("American Walnut");
    expect(walnutDoor.cents / oakDoor.cents).toBeCloseTo(96 / 68, 3);
    expect(part(walnut, "Side panel")).toEqual(part(quote, "Side panel"));
    expect(walnut.totalCents).toBeGreaterThan(quote.totalCents);
  });

  it("counts the hardware the layout places", () => {
    const hinges = layout.hardware.filter((item) => item.kind === "hinge").length;
    expect(hardware(quote, "Hinge")?.quantity).toBe(hinges);
    expect(hardware(quote, "Drawer runners, pair")?.quantity).toBe(2);
    expect(hardware(quote, "Bar handle")?.quantity).toBe(6);
    expect(hardware(quote, "Hanging rail, 776 mm")).toMatchObject({ quantity: 1, cents: Math.round(12 * 0.776 * 100) });

    const knobs = quoteOf(withChange((c) => (c.handle = "knob")));
    expect(hardware(knobs, "Knob")?.quantity).toBe(6);
    expect(hardware(knobs, "Bar handle")).toBeUndefined();

    const none = quoteOf(withChange((c) => (c.handle = "none")));
    expect(none.hardware.map((line) => line.name)).not.toContain("Knob");
    expect(none.hardware.map((line) => line.name)).not.toContain("Bar handle");
  });

  it("swaps the plinth for legs", () => {
    expect(part(quote, "Plinth")).toHaveLength(1);
    expect(hardware(quote, "Adjustable leg")).toBeUndefined();

    const legs = quoteOf(withChange((c) => (c.base = "legs")));
    expect(part(legs, "Plinth")).toHaveLength(0);
    expect(hardware(legs, "Adjustable leg")?.quantity).toBe(8);
  });

  it("bands the front edge of the carcass and every edge of the fronts", () => {
    const openBox = quoteOf(
      withChange((c) => {
        c.dimensions.width = 800;
        c.columns = [{ id: "box", width: 764, interior: "shelves", shelves: 0, drawers: 0, door: false }];
        c.base = "none";
      }),
    );
    expect(openBox.edgeBanding.metres).toBeCloseTo((2 * 2200 + 2 * 764) / 1000);
    expect(openBox.edgeBanding.cents).toBe(Math.round(5.928 * 1.2 * 100));

    const [door] = part(
      quoteOf(
        withChange((c) => {
          c.dimensions.width = 800;
          c.columns = [{ id: "box", width: 764, interior: "shelves", shelves: 0, drawers: 0, door: true }];
          c.base = "none";
        }),
      ),
      "Door",
    );
    expect(door.quantity).toBe(2);
  });

  it("costs more as the wardrobe gains parts", () => {
    const moreDrawers = quoteOf(withChange((c) => (c.columns[1].drawers = 3)));
    expect(moreDrawers.totalCents).toBeGreaterThan(quote.totalCents);
    expect(hardware(moreDrawers, "Drawer runners, pair")?.quantity).toBe(3);
  });
});
