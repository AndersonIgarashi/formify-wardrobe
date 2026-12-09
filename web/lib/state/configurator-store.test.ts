import { describe, expect, it } from "vitest";
import { ApiRequestError, type ConfigurationsApi } from "@/lib/api/configurations-client";
import { MATERIALS } from "@/lib/domain/materials";
import { summarize, type ConfigurationInput, type SavedConfiguration } from "@/lib/domain/saved-configuration";
import { createConfiguratorStore, DEFAULT_NAME, saveStatus } from "./configurator-store";

const missing = () => new ApiRequestError(404, "not_found", "No saved configuration has this id");

function fakeApi() {
  const records = new Map<string, SavedConfiguration>();
  const calls: string[] = [];
  let tick = 0;

  const write = (id: string, input: ConfigurationInput): SavedConfiguration => {
    const stamp = new Date(Date.UTC(2026, 11, 7, 12, 0, ++tick)).toISOString();
    const record = { id, ...input, createdAt: records.get(id)?.createdAt ?? stamp, updatedAt: stamp };
    records.set(id, structuredClone(record));
    return record;
  };

  const api: ConfigurationsApi = {
    async list() {
      calls.push("list");
      return [...records.values()].map((record) => summarize(record, MATERIALS));
    },
    async read(id) {
      calls.push("read");
      const record = records.get(id);
      if (!record) throw missing();
      return structuredClone(record);
    },
    async create(input) {
      calls.push("create");
      return write(`00000000-0000-4000-8000-00000000000${records.size + 1}`, input);
    },
    async update(id, input) {
      calls.push("update");
      if (!records.has(id)) throw missing();
      return write(id, input);
    },
    async remove(id) {
      calls.push("remove");
      if (!records.delete(id)) throw missing();
    },
  };
  return { api, records, calls };
}

const setup = () => {
  const fake = fakeApi();
  const store = createConfiguratorStore({ catalog: MATERIALS, api: fake.api });
  return { ...fake, store, status: () => saveStatus(store.getState()) };
};

describe("selecting columns", () => {
  it("keeps the selection through edits and drops it with the column", () => {
    const { store } = setup();
    const [first, second] = store.getState().config.columns;
    store.getState().selectColumn(second.id);
    store.getState().hoverColumn(second.id);

    store.getState().updateColumn(second.id, { drawers: 0 });
    store.getState().setColumnWidth(second.id, 600);
    store.getState().removeColumn(first.id);
    expect(store.getState().selectedColumnId).toBe(second.id);
    expect(store.getState().hoveredColumnId).toBe(second.id);

    store.getState().removeColumn(second.id);
    expect(store.getState().selectedColumnId).toBeNull();
    expect(store.getState().hoveredColumnId).toBeNull();
  });

  it("selects a column as it is added, right after the one that was selected", () => {
    const { store } = setup();
    const [first] = store.getState().config.columns;
    store.getState().selectColumn(first.id);

    store.getState().addColumn(first.id);

    const { config, selectedColumnId } = store.getState();
    expect(config.columns).toHaveLength(4);
    expect(config.columns[1].id).toBe(selectedColumnId);
    expect(selectedColumnId).not.toBe(first.id);
  });

  it("leaves the selection alone when there is no room for another column", () => {
    const { store } = setup();
    for (let count = 3; count < 8; count++) store.getState().addColumn();
    const selected = store.getState().selectedColumnId;

    store.getState().addColumn();

    expect(store.getState().config.columns).toHaveLength(8);
    expect(store.getState().selectedColumnId).toBe(selected);
  });

  it("does not notify anyone when the pointer stays on the same column", () => {
    const { store } = setup();
    const [first] = store.getState().config.columns;
    let notified = 0;
    store.subscribe(() => notified++);

    store.getState().hoverColumn(first.id);
    store.getState().hoverColumn(first.id);
    store.getState().hoverColumn(null);

    expect(notified).toBe(2);
  });

  it("opens the Edit tab when a column is selected from anywhere", () => {
    const { store } = setup();
    store.getState().setPanelTab("price");
    store.getState().selectColumn(null);
    expect(store.getState().panelTab).toBe("price");

    store.getState().selectColumn(store.getState().config.columns[2].id);
    expect(store.getState().panelTab).toBe("edit");
  });

  it("starts another design with nothing selected", async () => {
    const { store } = setup();
    await store.getState().save();
    const { saved, config } = store.getState();
    store.getState().selectColumn(config.columns[0].id);
    store.getState().hoverColumn(config.columns[0].id);

    await store.getState().open(saved!.id);
    expect(store.getState().selectedColumnId).toBeNull();
    expect(store.getState().hoveredColumnId).toBeNull();

    store.getState().selectColumn(config.columns[0].id);
    store.getState().startNew();
    expect(store.getState().selectedColumnId).toBeNull();
  });
});

describe("pricing", () => {
  it("keeps the quote in step with the configuration", () => {
    const { store } = setup();
    const before = store.getState().quote.totalCents;

    store.getState().setMaterial("fronts", "walnut");
    const walnut = store.getState().quote;
    expect(walnut.totalCents).toBeGreaterThan(before);
    expect(walnut.parts.find((line) => line.name === "Door")?.material).toBe("American Walnut");

    store.getState().setDimension("height", 1800);
    expect(store.getState().quote.totalCents).toBeLessThan(walnut.totalCents);
  });
});

describe("saving and opening designs", () => {
  it("creates on the first save and updates the same record afterwards", async () => {
    const { store, records, calls, status } = setup();
    expect(status()).toBe("new");

    store.getState().setMaterial("fronts", "walnut");
    expect(status()).toBe("unsaved");

    store.getState().setName("  Hallway  ");
    await store.getState().save();
    const { saved, designs, name } = store.getState();

    expect(status()).toBe("saved");
    expect(name).toBe("Hallway");
    expect(designs).toHaveLength(1);
    expect(records.get(saved!.id)?.config.materials.fronts).toBe("walnut");

    store.getState().setDimension("height", 2000);
    expect(status()).toBe("unsaved");
    await store.getState().save();

    expect(calls).toEqual(["create", "list", "update", "list"]);
    expect(records.size).toBe(1);
    expect(records.get(saved!.id)?.config.dimensions.height).toBe(2000);
    expect(status()).toBe("saved");
  });

  it("names an unnamed design and counts a rename as an unsaved change", async () => {
    const { store, status } = setup();
    store.getState().setName("   ");
    await store.getState().save();
    expect(store.getState().saved?.name).toBe(DEFAULT_NAME);

    store.getState().setName("Guest room");
    expect(status()).toBe("unsaved");
  });

  it("saves a copy as a second record and keeps working on the copy", async () => {
    const { store, records } = setup();
    await store.getState().save();
    const original = store.getState().saved!.id;

    await store.getState().saveCopy();

    expect(records.size).toBe(2);
    expect(store.getState().saved!.id).not.toBe(original);
  });

  it("opens a saved design into the layout the viewer draws", async () => {
    const { store, status } = setup();
    store.getState().setDimension("height", 2000);
    store.getState().removeColumn(store.getState().config.columns[0].id);
    await store.getState().save();
    const { saved, config: stored, layout: drawn } = store.getState();

    store.getState().startNew();
    expect(status()).toBe("new");
    expect(store.getState().config.dimensions.height).toBe(2200);

    await store.getState().open(saved!.id);
    const { config, layout, name } = store.getState();

    expect(config).toEqual(stored);
    expect(layout).toEqual(drawn);
    expect(name).toBe(saved!.name);
    expect(status()).toBe("saved");
  });

  it("starts from a design handed over by the server", () => {
    const { api } = fakeApi();
    const first = createConfiguratorStore({ catalog: MATERIALS, api });
    first.getState().setMaterial("carcass", "graphite");
    const record: SavedConfiguration = {
      id: "00000000-0000-4000-8000-000000000009",
      name: "From a link",
      config: first.getState().config,
      createdAt: "2026-12-07T12:00:00.000Z",
      updatedAt: "2026-12-07T12:00:00.000Z",
    };

    const store = createConfiguratorStore({ catalog: MATERIALS, api, saved: record });

    expect(store.getState().config.materials.carcass).toBe("graphite");
    expect(saveStatus(store.getState())).toBe("saved");
  });

  it("deletes the open design but leaves it on screen as a new one", async () => {
    const { store, records, status } = setup();
    store.getState().setDimension("depth", 500);
    await store.getState().save();

    await store.getState().remove(store.getState().saved!.id);

    expect(records.size).toBe(0);
    expect(store.getState().designs).toEqual([]);
    expect(store.getState().saved).toBeNull();
    expect(store.getState().config.dimensions.depth).toBe(500);
    expect(status()).toBe("new");
  });

  it("explains a save that failed because the design was deleted elsewhere", async () => {
    const { store, records, status } = setup();
    await store.getState().save();
    records.clear();

    store.getState().setDimension("height", 2000);
    await store.getState().save();

    expect(store.getState().notice).toMatch(/deleted somewhere else/);
    expect(store.getState().saved).toBeNull();
    expect(store.getState().activity).toBeNull();
    expect(status()).toBe("unsaved");

    await store.getState().save();
    expect(records.size).toBe(1);
    expect(status()).toBe("saved");
  });

  it("reports an unreachable server and keeps the unsaved work", async () => {
    const { store, api, status } = setup();
    api.create = async () => {
      throw new ApiRequestError(0, "network_error", "Could not reach the server");
    };
    store.getState().setDimension("height", 2000);

    await store.getState().save();

    expect(store.getState().notice).toBe("Could not reach the server");
    expect(store.getState().config.dimensions.height).toBe(2000);
    expect(status()).toBe("unsaved");
  });

  it("refreshes the list when a design to open is already gone", async () => {
    const { store, records } = setup();
    await store.getState().save();
    const id = store.getState().saved!.id;
    store.getState().startNew();
    records.clear();

    await store.getState().open(id);

    expect(store.getState().notice).toBe("That design no longer exists.");
    expect(store.getState().designs).toEqual([]);
  });
});
