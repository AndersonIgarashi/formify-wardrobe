"use client";

import { useEffect, useRef } from "react";
import { useConfiguratorStore } from "@/components/configurator/ConfiguratorProvider";
import { WardrobeViewer } from "@/lib/three/WardrobeViewer";

// The view toolbar sits over the top of the canvas.
const TOOLBAR_SPACE = 64;

export default function WardrobeCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const store = useConfiguratorStore();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const viewer = new WardrobeViewer(container, store, {
      stats: new URLSearchParams(window.location.search).has("stats"),
      insetTop: TOOLBAR_SPACE,
    });
    return () => viewer.dispose();
  }, [store]);

  return <div ref={containerRef} className="absolute inset-0 touch-none" />;
}
