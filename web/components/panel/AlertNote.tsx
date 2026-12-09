"use client";

import { useConfigurator } from "@/components/configurator/ConfiguratorProvider";
import { GhostButton } from "@/components/ui/controls";
import type { Alert } from "@/lib/domain/alerts";

export function AlertNote({ alert, onSelect }: { alert: Alert; onSelect?: () => void }) {
  const applyFix = useConfigurator((state) => state.applyFix);
  const fix = alert.fix;

  return (
    <div className="rounded-lg border border-amber-400/40 bg-amber-400/5 p-3 text-sm">
      {onSelect ? (
        <button type="button" className="text-left" onClick={onSelect}>
          {alert.message}
        </button>
      ) : (
        <p>{alert.message}</p>
      )}
      {fix && (
        <div className="mt-2">
          <GhostButton tone="accent" onClick={() => applyFix(fix)}>
            {fix.label}
          </GhostButton>
        </div>
      )}
    </div>
  );
}
