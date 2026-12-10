import { subscribeWithSelector } from "zustand/middleware";
import { createStore } from "zustand/vanilla";
import { ApiRequestError, type ConfigurationsApi } from "@/lib/api/configurations-client";
import { evaluateAlerts, type Alert, type AlertFix } from "@/lib/domain/alerts";
import type {
  BaseType,
  Dimensions,
  HandleType,
  MaterialSlot,
  WardrobeConfig,
} from "@/lib/domain/config";
import { createDefaultConfig } from "@/lib/domain/defaults";
import { buildLayout, type WardrobeLayout } from "@/lib/domain/layout";
import type { MaterialPreset } from "@/lib/domain/materials";
import { buildQuote, type Quote } from "@/lib/domain/pricing";
import {
  ConfigurationInputSchema,
  type ConfigurationSummary,
  type SavedConfiguration,
} from "@/lib/domain/saved-configuration";
import * as sizing from "@/lib/domain/sizing";
import type { Unit } from "@/lib/domain/units";

export type { Unit };
export type PanelTab = "edit" | "price" | "alerts" | "designs";

export interface ViewOptions {
  doors: boolean;
  dimensions: boolean;
  unit: Unit;
}

export interface SavedState {
  id: string;
  name: string;
  updatedAt: string;
}

export type Activity = "saving" | "opening" | "deleting";
export type SaveStatus = "new" | "unsaved" | "saved";

export interface ConfiguratorSetup {
  catalog: readonly MaterialPreset[];
  api: ConfigurationsApi;
  saved?: SavedConfiguration | null;
  designs?: ConfigurationSummary[];
  notice?: string | null;
}

export interface ConfiguratorState {
  config: WardrobeConfig;
  layout: WardrobeLayout;
  alerts: Alert[];
  quote: Quote;
  catalog: readonly MaterialPreset[];
  selectedColumnId: string | null;
  /** The column under the pointer, in the 3D view or in the list, so each can light up the other. */
  hoveredColumnId: string | null;
  view: ViewOptions;
  panelTab: PanelTab;

  name: string;
  saved: SavedState | null;
  /** The configuration as it was last saved, opened or started: editing replaces `config`, never this. */
  baseline: WardrobeConfig;
  designs: ConfigurationSummary[];
  activity: Activity | null;
  notice: string | null;

  setDimension: (key: keyof Dimensions, value: number) => void;
  setColumnWidth: (columnId: string, width: number) => void;
  updateColumn: (columnId: string, patch: sizing.ColumnPatch) => void;
  addColumn: (afterId?: string) => void;
  removeColumn: (columnId: string) => void;
  splitColumn: (columnId: string) => void;
  equalizeColumns: () => void;
  setBase: (base: BaseType) => void;
  setHandle: (handle: HandleType) => void;
  setMaterial: (slot: MaterialSlot, materialId: string) => void;
  applyFix: (fix: AlertFix) => void;
  selectColumn: (columnId: string | null) => void;
  hoverColumn: (columnId: string | null) => void;
  setView: (patch: Partial<ViewOptions>) => void;
  setPanelTab: (tab: PanelTab) => void;

  setName: (name: string) => void;
  save: () => Promise<void>;
  saveCopy: () => Promise<void>;
  open: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  startNew: () => void;
  dismissNotice: () => void;
}

export const DEFAULT_NAME = "Untitled wardrobe";

export function saveStatus({ config, baseline, name, saved }: ConfiguratorState): SaveStatus {
  if (config !== baseline || (saved !== null && name.trim() !== saved.name)) return "unsaved";
  return saved ? "saved" : "new";
}

const isMissing = (error: unknown) => error instanceof ApiRequestError && error.status === 404;

function describe(error: unknown): string {
  if (error instanceof ApiRequestError && error.issues.length > 0) {
    return `${error.message}: ${error.issues[0].message}`;
  }
  return error instanceof Error ? error.message : "Something went wrong";
}

const toSavedState = ({ id, name, updatedAt }: SavedConfiguration): SavedState => ({ id, name, updatedAt });

function derive(config: WardrobeConfig, catalog: readonly MaterialPreset[]) {
  const layout = buildLayout(config);
  return { config, layout, alerts: evaluateAlerts(config, layout), quote: buildQuote(config, layout, catalog) };
}

export function createConfiguratorStore({
  catalog,
  api,
  saved = null,
  designs = [],
  notice = null,
}: ConfiguratorSetup) {
  const initialConfig = saved?.config ?? createDefaultConfig();

  return createStore<ConfiguratorState>()(
    subscribeWithSelector((set, get) => {
      const commit = (update: (config: WardrobeConfig) => WardrobeConfig) => {
        const current = get().config;
        const next = update(current);
        if (next === current) return;
        const surviving = (id: string | null) => (next.columns.some((column) => column.id === id) ? id : null);
        set({
          ...derive(next, catalog),
          selectedColumnId: surviving(get().selectedColumnId),
          hoveredColumnId: surviving(get().hoveredColumnId),
        });
      };

      const run = async (activity: Activity, task: () => Promise<void>) => {
        if (get().activity) return;
        set({ activity, notice: null });
        try {
          await task();
        } catch (error) {
          set({ notice: describe(error) });
        } finally {
          set({ activity: null });
        }
      };

      const persist = (id: string | null) =>
        run("saving", async () => {
          const { name, config } = get();
          const input = ConfigurationInputSchema.safeParse({ name: name.trim() || DEFAULT_NAME, config });
          if (!input.success) throw new Error(input.error.issues[0].message);

          const record = await (id ? api.update(id, input.data) : api.create(input.data)).catch(
            (error: unknown) => {
              if (!id || !isMissing(error)) throw error;
              set({ saved: null });
              throw new Error("This design was deleted somewhere else. Save again to keep it as a new one.");
            },
          );
          set({
            name: get().name === name ? record.name : get().name,
            baseline: config,
            saved: toSavedState(record),
          });
          set({ designs: await api.list() });
        });

      return {
        ...derive(initialConfig, catalog),
        catalog,
        selectedColumnId: null,
        hoveredColumnId: null,
        view: { doors: true, dimensions: true, unit: "mm" },
        panelTab: "edit",

        name: saved?.name ?? DEFAULT_NAME,
        saved: saved ? toSavedState(saved) : null,
        baseline: initialConfig,
        designs,
        activity: null,
        notice,

        setDimension: (key, value) => commit((c) => sizing.setDimension(c, key, value)),
        setColumnWidth: (id, width) => commit((c) => sizing.setColumnWidth(c, id, width)),
        updateColumn: (id, patch) => commit((c) => sizing.updateColumn(c, id, patch)),
        addColumn: (afterId) => {
          const known = new Set(get().config.columns.map((column) => column.id));
          commit((c) => sizing.addColumn(c, afterId));
          const added = get().config.columns.find((column) => !known.has(column.id));
          if (added) set({ selectedColumnId: added.id });
        },
        removeColumn: (id) => commit((c) => sizing.removeColumn(c, id)),
        splitColumn: (id) => commit((c) => sizing.splitColumn(c, id)),
        equalizeColumns: () => commit(sizing.equalizeColumns),
        setBase: (base) => commit((c) => ({ ...c, base })),
        setHandle: (handle) => commit((c) => ({ ...c, handle })),
        setMaterial: (slot, materialId) =>
          commit((c) => ({ ...c, materials: { ...c.materials, [slot]: materialId } })),
        applyFix: (fix) =>
          commit((c) => {
            switch (fix.kind) {
              case "splitColumn":
                return sizing.splitColumn(c, fix.columnId);
              case "updateColumn":
                return sizing.updateColumn(c, fix.columnId, fix.patch);
              case "setDepth":
                return sizing.setDimension(c, "depth", fix.depth);
            }
          }),
        selectColumn: (selectedColumnId) =>
          set(selectedColumnId ? { selectedColumnId, panelTab: "edit" } : { selectedColumnId }),
        hoverColumn: (hoveredColumnId) => {
          if (hoveredColumnId !== get().hoveredColumnId) set({ hoveredColumnId });
        },
        setView: (patch) => set((state) => ({ view: { ...state.view, ...patch } })),
        setPanelTab: (panelTab) => set({ panelTab }),

        setName: (name) => set({ name }),
        save: () => persist(get().saved?.id ?? null),
        saveCopy: () => persist(null),
        open: (id) =>
          run("opening", async () => {
            const record = await api.read(id).catch(async (error: unknown) => {
              if (!isMissing(error)) throw error;
              set({ designs: await api.list() });
              throw new Error("That design no longer exists.");
            });
            set({
              ...derive(record.config, catalog),
              selectedColumnId: null,
              hoveredColumnId: null,
              name: record.name,
              baseline: record.config,
              saved: toSavedState(record),
            });
          }),
        remove: (id) =>
          run("deleting", async () => {
            await api.remove(id).catch((error: unknown) => {
              if (!isMissing(error)) throw error;
            });
            if (get().saved?.id === id) set({ saved: null });
            set({ designs: await api.list() });
          }),
        startNew: () => {
          const config = createDefaultConfig();
          set({
            ...derive(config, catalog),
            selectedColumnId: null,
            hoveredColumnId: null,
            name: DEFAULT_NAME,
            baseline: config,
            saved: null,
            notice: null,
          });
        },
        dismissNotice: () => set({ notice: null }),
      };
    }),
  );
}

export type ConfiguratorStore = ReturnType<typeof createConfiguratorStore>;
