"use client";

import dynamic from "next/dynamic";

export const Viewer = dynamic(() => import("./WardrobeCanvas"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 grid place-items-center text-sm text-muted">
      Loading 3D view…
    </div>
  ),
});
