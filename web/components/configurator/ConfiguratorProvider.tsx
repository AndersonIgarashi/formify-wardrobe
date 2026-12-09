"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { configurationsApi } from "@/lib/api/configurations-client";
import {
  createConfiguratorStore,
  type ConfiguratorSetup,
  type ConfiguratorState,
  type ConfiguratorStore,
} from "@/lib/state/configurator-store";

const ConfiguratorContext = createContext<ConfiguratorStore | null>(null);

export function ConfiguratorProvider({
  children,
  ...setup
}: Omit<ConfiguratorSetup, "api"> & { children: ReactNode }) {
  const [store] = useState(() => createConfiguratorStore({ ...setup, api: configurationsApi }));
  return <ConfiguratorContext value={store}>{children}</ConfiguratorContext>;
}

export function useConfiguratorStore(): ConfiguratorStore {
  const store = useContext(ConfiguratorContext);
  if (!store) {
    throw new Error("useConfiguratorStore must be used inside <ConfiguratorProvider>");
  }
  return store;
}

export function useConfigurator<T>(selector: (state: ConfiguratorState) => T): T {
  return useStore(useConfiguratorStore(), selector);
}
