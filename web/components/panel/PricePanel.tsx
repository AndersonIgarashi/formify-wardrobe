"use client";

import type { ReactNode } from "react";
import { useConfigurator } from "@/components/configurator/ConfiguratorProvider";
import { Card } from "@/components/ui/controls";
import { formatMoney } from "@/components/ui/money";
import { DEFAULT_PRICE_LIST } from "@/lib/domain/pricing";

const { sheet, sheetYield, markup } = DEFAULT_PRICE_LIST;
const size = (...millimetres: number[]) => millimetres.join(" × ");
const pieces = (count: number) => `${count} ${count === 1 ? "piece" : "pieces"}`;

function Line({ label, detail, cents, strong }: { label: string; detail?: ReactNode; cents: number; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1 text-sm ${strong ? "font-semibold" : ""}`}>
      <span>
        {label}
        {detail && <span className="ml-1.5 text-xs font-normal text-muted">{detail}</span>}
      </span>
      <span className="font-mono tabular-nums">{formatMoney(cents)}</span>
    </div>
  );
}

function Summary() {
  const quote = useConfigurator((state) => state.quote);
  const count = quote.parts.reduce((total, line) => total + line.quantity, 0);

  return (
    <Card title="Price" action={<span className="text-xs text-muted">excl. VAT</span>}>
      <p className="font-mono text-3xl font-semibold tabular-nums">{formatMoney(quote.totalCents)}</p>
      <div className="mt-3 border-t border-border pt-2">
        <Line label="Boards" detail={pieces(count)} cents={quote.boardsCents} />
        <Line label="Edge banding" detail={`${quote.edgeBanding.metres.toFixed(1)} m`} cents={quote.edgeBanding.cents} />
        <Line label="Hardware" cents={quote.hardwareCents} />
        <Line
          label="Labour and margin"
          detail={`+${Math.round((markup - 1) * 100)}%`}
          cents={quote.labourCents}
        />
        <div className="mt-1 border-t border-border pt-1">
          <Line label="Total" cents={quote.totalCents} strong />
        </div>
      </div>
    </Card>
  );
}

function CutList() {
  const { parts, sheets } = useConfigurator((state) => state.quote);
  const count = parts.reduce((total, line) => total + line.quantity, 0);

  return (
    <Card title="Cut list" action={<span className="text-xs text-muted">{pieces(count)}</span>}>
      <ul className="text-sm">
        {parts.map((line) => (
          <li key={line.key} className="border-t border-border py-1.5 first:border-t-0">
            <div className="flex justify-between gap-3">
              <span>
                {line.name}
                <span className="ml-1.5 font-mono text-xs text-muted">× {line.quantity}</span>
              </span>
              <span className="font-mono tabular-nums">{formatMoney(line.cents)}</span>
            </div>
            <p className="text-xs text-muted">
              {line.material} ·{" "}
              <span className="font-mono tabular-nums" title="Length along the grain × width × thickness">
                {size(line.length, line.width, line.thickness)} mm
              </span>
            </p>
          </li>
        ))}
      </ul>
      <div className="mt-3 border-t border-border pt-2 text-xs text-muted">
        <p>
          Sheets of {size(sheet.length, sheet.width)} mm, {Math.round(sheetYield * 100)}% of each used
        </p>
        <ul className="mt-1 space-y-0.5">
          {sheets.map((use) => (
            <li key={use.material} className="flex justify-between gap-3">
              <span>{use.material}</span>
              <span className="font-mono tabular-nums">
                {use.area.toFixed(2)} m² · {use.sheets} {use.sheets === 1 ? "sheet" : "sheets"}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function HardwareList() {
  const hardware = useConfigurator((state) => state.quote.hardware);

  return (
    <Card title="Hardware">
      {hardware.length === 0 ? (
        <p className="text-sm text-muted">No hardware.</p>
      ) : (
        <ul className="text-sm">
          {hardware.map((line) => (
            <li key={line.key} className="flex justify-between gap-3 border-t border-border py-1.5 first:border-t-0">
              <span>
                {line.name}
                <span className="ml-1.5 font-mono text-xs text-muted">× {line.quantity}</span>
              </span>
              <span className="font-mono tabular-nums">{formatMoney(line.cents)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function PricePanel() {
  return (
    <>
      <Summary />
      <CutList />
      <HardwareList />
    </>
  );
}
