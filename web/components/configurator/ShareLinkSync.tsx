"use client";

import { useEffect } from "react";
import { useConfigurator } from "./ConfiguratorProvider";

export function ShareLinkSync() {
  const id = useConfigurator((state) => state.saved?.id ?? null);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("id") === id) return;
    if (id) url.searchParams.set("id", id);
    else url.searchParams.delete("id");
    window.history.replaceState(null, "", url);
  }, [id]);

  return null;
}
