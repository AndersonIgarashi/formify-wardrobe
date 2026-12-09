"use client";

import { useConfigurator } from "@/components/configurator/ConfiguratorProvider";
import { Card } from "@/components/ui/controls";
import { AlertNote } from "./AlertNote";

export function AlertsPanel() {
  const alerts = useConfigurator((state) => state.alerts);
  const selectColumn = useConfigurator((state) => state.selectColumn);

  return (
    <Card
      title="Alerts"
      action={
        alerts.length > 0 && (
          <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-semibold text-background">
            {alerts.length}
          </span>
        )
      }
    >
      {alerts.length === 0 ? (
        <p className="text-sm text-muted">No alerts. This design passes the workshop checks.</p>
      ) : (
        <ul className="space-y-2">
          {alerts.map((alert) => (
            <li key={alert.id}>
              <AlertNote
                alert={alert}
                onSelect={alert.columnId ? () => selectColumn(alert.columnId) : undefined}
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
