"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useConfigurator } from "@/components/configurator/ConfiguratorProvider";
import { Card } from "@/components/ui/controls";
import { buildFrontView, type FrontColumn, type FrontDimension, type FrontPart, type Rect } from "@/lib/domain/front-view";
import { formatLength, type Unit } from "@/lib/domain/units";

const MARGIN = { top: 24, right: 6, bottom: 24, left: 28 };
const MAX_DRAWING_HEIGHT = 300;
const TICK = 3;
const LABEL_SIZE = 10;
const CHAR_WIDTH = 6.2;

const COLORS = {
  back: "#23282e",
  board: "#8d949c",
  front: "rgb(232 234 237 / 0.08)",
  line: "rgb(232 234 237 / 0.6)",
  hardware: "#e8eaed",
  dimension: "#8d949c",
  label: "#e8eaed",
  alert: "#fbbf24",
  accent: "#34c08f",
  halo: "#1f2328",
};

interface Frame {
  scale: number;
  x: (mm: number) => number;
  y: (mm: number) => number;
  box: (rect: Rect) => { x: number; y: number; width: number; height: number };
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, width] as const;
}

function frameFor(width: number, height: number, available: number): Frame & { height: number } {
  const room = available - MARGIN.left - MARGIN.right;
  const scale = Math.min(room / width, MAX_DRAWING_HEIGHT / height);
  const left = MARGIN.left + (room - width * scale) / 2;
  const x = (mm: number) => left + mm * scale;
  const y = (mm: number) => MARGIN.top + (height - mm) * scale;
  return {
    scale,
    x,
    y,
    box: (rect) => ({ x: x(rect.x0), y: y(rect.y1), width: (rect.x1 - rect.x0) * scale, height: (rect.y1 - rect.y0) * scale }),
    height: MARGIN.top + height * scale + MARGIN.bottom,
  };
}

function Part({ part, frame }: { part: FrontPart; frame: Frame }) {
  const box = frame.box(part);

  if (part.kind === "back") return <rect {...box} fill={COLORS.back} />;
  if (part.kind === "carcass" || part.kind === "leg") return <rect {...box} fill={COLORS.board} />;
  if (part.kind === "front") return <rect {...box} fill={COLORS.front} stroke={COLORS.line} strokeWidth={1} />;

  // A door is dashed so the interior stays readable, with two lines meeting on its hinge side.
  const hingeX = part.hinge === "left" ? box.x : box.x + box.width;
  const freeX = part.hinge === "left" ? box.x + box.width : box.x;
  const middle = box.y + box.height / 2;
  return (
    <g fill="none" stroke={COLORS.line} strokeWidth={1}>
      <rect {...box} strokeDasharray="4 3" />
      <path d={`M${freeX},${box.y} L${hingeX},${middle} L${freeX},${box.y + box.height}`} strokeDasharray="2 3" strokeOpacity={0.7} />
    </g>
  );
}

function Label({ x, y, text, color, rotate }: { x: number; y: number; text: string; color: string; rotate?: boolean }) {
  return (
    <text
      x={x}
      y={y}
      transform={rotate ? `rotate(-90 ${x} ${y})` : undefined}
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={LABEL_SIZE}
      fill={color}
      stroke={COLORS.halo}
      strokeWidth={4}
      paintOrder="stroke"
      className="font-mono tabular-nums"
    >
      {text}
    </text>
  );
}

function Measure({
  dimension,
  frame,
  unit,
  color,
}: {
  dimension: FrontDimension;
  frame: Frame;
  unit: Unit;
  color: string;
}) {
  const text = formatLength(dimension.to - dimension.from, unit);
  const length = (dimension.to - dimension.from) * frame.scale;

  if (dimension.axis === "x") {
    const y = dimension.place === "above" ? MARGIN.top / 2 : frame.y(dimension.at) + MARGIN.bottom / 2;
    const x0 = frame.x(dimension.from);
    const x1 = frame.x(dimension.to);
    return (
      <g>
        <path
          d={`M${x0},${y} H${x1} M${x0 - TICK},${y + TICK} L${x0 + TICK},${y - TICK} M${x1 - TICK},${y + TICK} L${x1 + TICK},${y - TICK}`}
          stroke={COLORS.dimension}
          strokeWidth={1}
        />
        {length > text.length * CHAR_WIDTH + 4 && <Label x={(x0 + x1) / 2} y={y} text={text} color={color} />}
      </g>
    );
  }

  const x = dimension.place === "left" ? frame.x(0) - MARGIN.left / 2 : frame.x(dimension.at);
  const y0 = frame.y(dimension.from);
  const y1 = frame.y(dimension.to);
  const inside = dimension.place === "inside";
  const fits = inside ? length >= LABEL_SIZE + 6 : length > text.length * CHAR_WIDTH + 4;
  return (
    <g>
      <path
        d={`M${x},${y0} V${y1} M${x - TICK},${y0 + TICK} L${x + TICK},${y0 - TICK} M${x - TICK},${y1 + TICK} L${x + TICK},${y1 - TICK}`}
        stroke={COLORS.dimension}
        strokeWidth={1}
        strokeOpacity={inside ? 0.7 : 1}
      />
      {fits && <Label x={x} y={(y0 + y1) / 2} text={text} color={color} rotate={!inside} />}
    </g>
  );
}

function ColumnArea({ column, frame, unit }: { column: FrontColumn; frame: Frame; unit: Unit }) {
  const selected = useConfigurator((state) => state.selectedColumnId === column.id);
  const selectColumn = useConfigurator((state) => state.selectColumn);
  const hoverColumn = useConfigurator((state) => state.hoverColumn);

  const toggle = () => selectColumn(selected ? null : column.id);
  const onKeyDown = (event: KeyboardEvent<SVGRectElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    toggle();
  };

  return (
    <rect
      {...frame.box(column.area)}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`Column ${column.index + 1}, ${formatLength(column.width, unit)} ${unit} clear`}
      fill="transparent"
      className="front-view-column cursor-pointer"
      onClick={toggle}
      onKeyDown={onKeyDown}
      onPointerEnter={() => hoverColumn(column.id)}
      onPointerLeave={() => hoverColumn(null)}
    />
  );
}

function Drawing({ available }: { available: number }) {
  const layout = useConfigurator((state) => state.layout);
  const doors = useConfigurator((state) => state.view.doors);
  const unit = useConfigurator((state) => state.view.unit);
  const selectedId = useConfigurator((state) => state.selectedColumnId);
  const hoveredId = useConfigurator((state) => state.hoveredColumnId);
  const alerts = useConfigurator((state) => state.alerts);

  const view = useMemo(() => buildFrontView(layout, { doors }), [layout, doors]);
  const frame = frameFor(view.width, view.height, available);
  const warned = new Set(alerts.map((alert) => alert.columnId));
  const parts = (kinds: FrontPart["kind"][]) =>
    view.parts.filter((part) => kinds.includes(part.kind)).map((part) => <Part key={part.id} part={part} frame={frame} />);

  return (
    <svg
      width={available}
      height={frame.height}
      viewBox={`0 0 ${available} ${frame.height}`}
      role="group"
      aria-label={`Front view, ${view.width} by ${view.height} mm`}
      className="block select-none"
    >
      {parts(["back"])}
      {view.columns.map((column) => {
        const highlight = column.id === selectedId ? COLORS.accent : column.id === hoveredId ? COLORS.label : null;
        if (!highlight) return null;
        return (
          <rect
            key={column.id}
            {...frame.box(column.opening)}
            fill={highlight}
            fillOpacity={column.id === selectedId ? 0.16 : 0.06}
            stroke={column.id === selectedId ? COLORS.accent : "none"}
            strokeWidth={1.5}
          />
        );
      })}
      {parts(["carcass", "leg"])}
      {view.strokes
        .filter((stroke) => stroke.kind === "rail")
        .map((stroke) => (
          <line
            key={stroke.id}
            x1={frame.x(stroke.from[0])}
            y1={frame.y(stroke.from[1])}
            x2={frame.x(stroke.to[0])}
            y2={frame.y(stroke.to[1])}
            stroke={COLORS.hardware}
            strokeOpacity={0.75}
            strokeWidth={2}
            strokeLinecap="round"
          />
        ))}
      {parts(["front", "door"])}
      {view.strokes
        .filter((stroke) => stroke.kind === "handle")
        .map((stroke) => (
          <line
            key={stroke.id}
            x1={frame.x(stroke.from[0])}
            y1={frame.y(stroke.from[1])}
            x2={frame.x(stroke.to[0])}
            y2={frame.y(stroke.to[1])}
            stroke={COLORS.hardware}
            strokeWidth={2}
            strokeLinecap="round"
          />
        ))}
      {view.knobs.map((knob) => (
        <circle
          key={knob.id}
          cx={frame.x(knob.at[0])}
          cy={frame.y(knob.at[1])}
          r={Math.max(1.5, 14 * frame.scale)}
          fill={COLORS.hardware}
        />
      ))}
      {view.dimensions.map((dimension) => (
        <Measure
          key={dimension.id}
          dimension={dimension}
          frame={frame}
          unit={unit}
          color={dimension.place === "below" && warned.has(dimension.columnId) ? COLORS.alert : COLORS.label}
        />
      ))}
      {view.columns.map((column) => (
        <ColumnArea key={column.id} column={column} frame={frame} unit={unit} />
      ))}
    </svg>
  );
}

export function FrontViewPanel() {
  const unit = useConfigurator((state) => state.view.unit);
  const [ref, width] = useWidth();

  return (
    <Card title="Front view" action={<span className="text-xs text-muted">Sizes in {unit}</span>}>
      <div ref={ref}>{width > 0 && <Drawing available={width} />}</div>
    </Card>
  );
}
