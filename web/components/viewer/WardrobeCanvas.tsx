"use client";

import { useEffect, useRef } from "react";
import { useConfiguratorStore } from "@/components/configurator/ConfiguratorProvider";
import { WardrobeViewer } from "@/lib/three/WardrobeViewer";

export default function WardrobeCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const store = useConfiguratorStore();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const viewer = new WardrobeViewer(container, store, {
      stats: new URLSearchParams(window.location.search).has("stats"),
    });
    return () => viewer.dispose();
  }, [store]);

  return <div ref={containerRef} className="absolute inset-0 touch-none" />;
}
