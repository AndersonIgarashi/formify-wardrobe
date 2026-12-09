"use client";

import { useConfigurator } from "@/components/configurator/ConfiguratorProvider";
import { Segmented } from "@/components/ui/controls";

const UNIT_OPTIONS = [
  { value: "mm", label: "mm" },
  { value: "cm", label: "cm" },
] as const;

function Toggle({ label, pressed, onChange }: { label: string; pressed: boolean; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => onChange(!pressed)}
      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
        pressed ? "border-accent/60 bg-accent/15 text-accent" : "border-border text-muted hover:text-foreground"
      }`}
    >
      {label}
    </button>
  );
}

export function ViewToolbar() {
  const view = useConfigurator((state) => state.view);
  const setView = useConfigurator((state) => state.setView);

  return (
    <div className="absolute left-4 top-4 z-10 flex items-center gap-2 rounded-lg border border-border bg-panel/90 p-1.5 backdrop-blur">
      <Toggle label="Doors" pressed={view.doors} onChange={(doors) => setView({ doors })} />
      <Toggle label="Dimensions" pressed={view.dimensions} onChange={(dimensions) => setView({ dimensions })} />
      <Segmented value={view.unit} options={UNIT_OPTIONS} onChange={(unit) => setView({ unit })} />
    </div>
  );
}
