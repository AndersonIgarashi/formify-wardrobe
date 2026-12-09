"use client";

import { useConfigurator } from "@/components/configurator/ConfiguratorProvider";
import { Card, NumberField } from "@/components/ui/controls";
import type { Dimensions } from "@/lib/domain/config";
import { LIMITS } from "@/lib/domain/constants";

const FIELDS: { key: keyof Dimensions; label: string }[] = [
  { key: "width", label: "Width" },
  { key: "height", label: "Height" },
  { key: "depth", label: "Depth" },
];

function DimensionSlider({ field }: { field: (typeof FIELDS)[number] }) {
  const value = useConfigurator((state) => state.config.dimensions[field.key]);
  const setDimension = useConfigurator((state) => state.setDimension);
  const { min, max } = LIMITS[field.key];

  return (
    <div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted">{field.label}</span>
        <NumberField
          label={field.label}
          value={value}
          suffix="mm"
          onCommit={(next) => setDimension(field.key, next)}
        />
      </div>
      <input
        type="range"
        aria-label={`${field.label} slider`}
        min={min}
        max={max}
        step={10}
        value={value}
        onChange={(event) => setDimension(field.key, Number(event.target.value))}
        className="mt-2 w-full"
      />
    </div>
  );
}

export function DimensionsPanel() {
  return (
    <Card title="Size">
      <div className="space-y-4">
        {FIELDS.map((field) => (
          <DimensionSlider key={field.key} field={field} />
        ))}
      </div>
    </Card>
  );
}
