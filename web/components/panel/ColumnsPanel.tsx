"use client";

import { useEffect, useRef } from "react";
import { useConfigurator } from "@/components/configurator/ConfiguratorProvider";
import { Card, GhostButton, NumberField, Row, Segmented, Stepper } from "@/components/ui/controls";
import type { Alert } from "@/lib/domain/alerts";
import type { Column } from "@/lib/domain/config";
import { LIMITS } from "@/lib/domain/constants";
import type { ColumnFrame } from "@/lib/domain/layout";
import { AlertNote } from "./AlertNote";

const INTERIOR_OPTIONS = [
  { value: "shelves", label: "Shelves" },
  { value: "hanging", label: "Hanging" },
] as const;

const DOOR_OPTIONS = [
  { value: "on", label: "Door" },
  { value: "off", label: "Open" },
] as const;

const count = (amount: number, one: string, many: string) => (amount === 1 ? `1 ${one}` : `${amount} ${many}`);

function summarize(column: Column, frame: ColumnFrame): string {
  const interior =
    column.interior === "hanging"
      ? "Hanging rail"
      : column.shelves === 0
        ? "No shelves"
        : count(column.shelves, "shelf", "shelves");
  const drawers = column.drawers > 0 ? [count(column.drawers, "drawer", "drawers")] : [];
  const front = !column.door ? "Open front" : frame.doorLeaves === 2 ? "Double door" : "Door";
  return [interior, ...drawers, front].join(" · ");
}

function clearSpace(frame: ColumnFrame): { label: string; value: string } {
  const heightOf = ({ y0, y1 }: { y0: number; y1: number }) => `${Math.round(y1 - y0)} mm`;
  const hanging = frame.compartments.find((compartment) => compartment.kind === "hanging");
  if (hanging) return { label: "Hanging height", value: heightOf(hanging) };
  const openings = frame.compartments.filter((compartment) => compartment.kind === "shelf");
  return { label: "Openings", value: `${openings.length} × ${heightOf(openings[0])}` };
}

function ColumnEditor({
  column,
  frame,
  alerts,
  canRemove,
}: {
  column: Column;
  frame: ColumnFrame;
  alerts: Alert[];
  canRemove: boolean;
}) {
  const setColumnWidth = useConfigurator((state) => state.setColumnWidth);
  const updateColumn = useConfigurator((state) => state.updateColumn);
  const splitColumn = useConfigurator((state) => state.splitColumn);
  const removeColumn = useConfigurator((state) => state.removeColumn);
  const space = clearSpace(frame);

  return (
    <div className="border-t border-border px-3 pb-3 pt-2">
      <Row label="Clear width">
        <NumberField
          label="Column clear width"
          value={column.width}
          suffix="mm"
          onCommit={(width) => setColumnWidth(column.id, width)}
        />
      </Row>
      <Row label="Interior">
        <Segmented
          value={column.interior}
          options={INTERIOR_OPTIONS}
          onChange={(interior) => updateColumn(column.id, { interior })}
        />
      </Row>
      {column.interior === "shelves" && (
        <Row label="Shelves">
          <Stepper
            label="shelves"
            value={column.shelves}
            min={LIMITS.shelves.min}
            max={LIMITS.shelves.max}
            onChange={(shelves) => updateColumn(column.id, { shelves })}
          />
        </Row>
      )}
      <Row label="Drawers">
        <Stepper
          label="drawers"
          value={column.drawers}
          min={LIMITS.drawers.min}
          max={LIMITS.drawers.max}
          onChange={(drawers) => updateColumn(column.id, { drawers })}
        />
      </Row>
      <Row label="Front">
        <Segmented
          value={column.door ? "on" : "off"}
          options={DOOR_OPTIONS}
          onChange={(value) => updateColumn(column.id, { door: value === "on" })}
        />
      </Row>
      <Row label={space.label}>
        <span className="font-mono text-xs tabular-nums">{space.value}</span>
      </Row>
      {alerts.length > 0 && (
        <div className="mt-2 space-y-2">
          {alerts.map((alert) => (
            <AlertNote key={alert.id} alert={alert} />
          ))}
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <GhostButton onClick={() => splitColumn(column.id)}>Split in two</GhostButton>
        <GhostButton tone="danger" disabled={!canRemove} onClick={() => removeColumn(column.id)}>
          Remove
        </GhostButton>
      </div>
    </div>
  );
}

function ColumnRow({
  column,
  frame,
  alerts,
  canRemove,
}: {
  column: Column;
  frame: ColumnFrame;
  alerts: Alert[];
  canRemove: boolean;
}) {
  const selected = useConfigurator((state) => state.selectedColumnId === column.id);
  const hovered = useConfigurator((state) => state.hoveredColumnId === column.id);
  const selectColumn = useConfigurator((state) => state.selectColumn);
  const hoverColumn = useConfigurator((state) => state.hoverColumn);
  const item = useRef<HTMLLIElement>(null);

  // A column can be selected from the 3D view or from an alert while its row is scrolled away.
  useEffect(() => {
    if (selected) item.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const border = selected ? "border-accent" : hovered ? "border-accent/50" : "border-border";

  return (
    <li
      ref={item}
      onPointerEnter={() => hoverColumn(column.id)}
      onPointerLeave={() => hoverColumn(null)}
      className={`overflow-hidden rounded-lg border transition-colors ${border}`}
    >
      <button
        type="button"
        aria-expanded={selected}
        onClick={() => selectColumn(selected ? null : column.id)}
        className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-white/5 ${
          hovered ? "bg-white/5" : ""
        }`}
      >
        <span>
          <span className="flex items-center gap-2 font-medium">
            Column {frame.index + 1}
            {alerts.length > 0 && <span className="size-2 rounded-full bg-amber-400" title="Has alerts" />}
          </span>
          <span className="block text-xs text-muted">{summarize(column, frame)}</span>
        </span>
        <span className="font-mono text-xs tabular-nums text-muted">{column.width} mm</span>
      </button>
      {selected && <ColumnEditor column={column} frame={frame} alerts={alerts} canRemove={canRemove} />}
    </li>
  );
}

export function ColumnsPanel() {
  const columns = useConfigurator((state) => state.config.columns);
  const frames = useConfigurator((state) => state.layout.columns);
  const alerts = useConfigurator((state) => state.alerts);
  const selectedId = useConfigurator((state) => state.selectedColumnId);
  const addColumn = useConfigurator((state) => state.addColumn);
  const equalizeColumns = useConfigurator((state) => state.equalizeColumns);

  return (
    <Card
      title="Columns"
      action={
        <div className="flex gap-2">
          <GhostButton onClick={equalizeColumns}>Equalize</GhostButton>
          <GhostButton
            tone="accent"
            disabled={columns.length >= LIMITS.columns.max}
            onClick={() => addColumn(selectedId ?? undefined)}
          >
            + Column
          </GhostButton>
        </div>
      }
    >
      <p className="mb-3 text-xs text-muted">Pick a column here, in the front view or in the 3D view to edit it.</p>
      <ul className="space-y-2">
        {columns.map((column, index) => (
          <ColumnRow
            key={column.id}
            column={column}
            frame={frames[index]}
            alerts={alerts.filter((alert) => alert.columnId === column.id)}
            canRemove={columns.length > 1}
          />
        ))}
      </ul>
    </Card>
  );
}
