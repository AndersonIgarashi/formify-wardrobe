"use client";

import type { CSSProperties } from "react";
import { useConfigurator } from "@/components/configurator/ConfiguratorProvider";
import { Card } from "@/components/ui/controls";
import type { MaterialSlot } from "@/lib/domain/config";
import { findMaterial, type MaterialPreset } from "@/lib/domain/materials";

const SLOTS: { slot: MaterialSlot; label: string }[] = [
  { slot: "carcass", label: "Carcass" },
  { slot: "fronts", label: "Fronts" },
];

function swatchStyle({ kind, wood }: MaterialPreset): CSSProperties {
  if (kind === "paint") return { background: wood.colorLight };
  const grain = `color-mix(in srgb, ${wood.colorLight}, ${wood.colorDark} 65%)`;
  return {
    background: `repeating-linear-gradient(94deg, ${wood.colorLight} 0 3px, ${grain} 6px, ${wood.colorLight} 10px)`,
  };
}

function SlotPicker({ slot, label }: (typeof SLOTS)[number]) {
  const catalog = useConfigurator((state) => state.catalog);
  const selectedId = useConfigurator((state) => state.config.materials[slot]);
  const setMaterial = useConfigurator((state) => state.setMaterial);
  const selected = findMaterial(catalog, selectedId);

  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-muted">{label}</span>
        <span>
          {selected.name} <span className="font-mono text-xs text-muted">€{selected.pricePerM2}/m²</span>
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={`${label} material`}>
        {catalog.map((material) => (
          <button
            key={material.id}
            type="button"
            role="radio"
            aria-checked={material.id === selected.id}
            aria-label={material.name}
            title={material.name}
            onClick={() => setMaterial(slot, material.id)}
            style={swatchStyle(material)}
            className={`size-9 rounded-lg border transition-shadow ${
              material.id === selected.id
                ? "border-accent ring-2 ring-accent"
                : "border-border hover:border-muted"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

export function MaterialsPanel() {
  return (
    <Card title="Materials">
      <div className="space-y-4">
        {SLOTS.map((entry) => (
          <SlotPicker key={entry.slot} {...entry} />
        ))}
      </div>
    </Card>
  );
}
