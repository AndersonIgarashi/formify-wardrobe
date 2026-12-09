"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { useConfigurator } from "@/components/configurator/ConfiguratorProvider";
import { GhostButton } from "@/components/ui/controls";
import { formatMoney } from "@/components/ui/money";
import type { PanelTab } from "@/lib/state/configurator-store";

const TABS: { id: PanelTab; label: string }[] = [
  { id: "edit", label: "Edit" },
  { id: "price", label: "Price" },
  { id: "alerts", label: "Alerts" },
  { id: "designs", label: "Designs" },
];

function Badge({ tab }: { tab: PanelTab }) {
  const alerts = useConfigurator((state) => state.alerts.length);
  const designs = useConfigurator((state) => state.designs.length);

  if (tab === "alerts" && alerts > 0) {
    return (
      <span className="rounded-full bg-amber-400 px-1.5 text-[11px] font-semibold leading-4 text-background">
        {alerts}
      </span>
    );
  }
  if (tab === "designs" && designs > 0) return <span className="text-xs text-muted">{designs}</span>;
  return null;
}

export function PanelTabs({ panels }: { panels: Record<PanelTab, ReactNode> }) {
  const active = useConfigurator((state) => state.panelTab);
  const setPanelTab = useConfigurator((state) => state.setPanelTab);

  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const index = TABS.findIndex((tab) => tab.id === active);
    const next = TABS[(index + step + TABS.length) % TABS.length].id;
    setPanelTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <>
      <div className="sticky -top-5 z-10 -mx-5 bg-panel px-5 py-2">
        <div
          role="tablist"
          aria-label="Panels"
          onKeyDown={moveFocus}
          className="flex gap-1 rounded-lg border border-border bg-card p-1"
        >
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              id={`tab-${id}`}
              type="button"
              role="tab"
              aria-selected={id === active}
              aria-controls={`tabpanel-${id}`}
              tabIndex={id === active ? 0 : -1}
              onClick={() => setPanelTab(id)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm transition-colors ${
                id === active ? "bg-accent/15 font-medium text-accent" : "text-muted hover:text-foreground"
              }`}
            >
              {label}
              <Badge tab={id} />
            </button>
          ))}
        </div>
      </div>
      <div
        id={`tabpanel-${active}`}
        role="tabpanel"
        aria-labelledby={`tab-${active}`}
        className="flex flex-col gap-4"
      >
        {panels[active]}
      </div>
    </>
  );
}

export function TotalBar() {
  const totalCents = useConfigurator((state) => state.quote.totalCents);
  const onPrice = useConfigurator((state) => state.panelTab === "price");
  const setPanelTab = useConfigurator((state) => state.setPanelTab);

  return (
    <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 mt-auto flex items-center justify-between gap-3 border-t border-border bg-panel px-5 py-3">
      <div>
        <p className="text-xs text-muted">Total, excl. VAT</p>
        <p className="font-mono text-xl font-semibold tabular-nums" aria-live="polite">
          {formatMoney(totalCents)}
        </p>
      </div>
      {!onPrice && <GhostButton onClick={() => setPanelTab("price")}>Price breakdown</GhostButton>}
    </div>
  );
}
