import * as THREE from "three";
import { LineMaterial, type LineMaterialParameters } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { dimensionLength, type Dimension, type DimensionSurface } from "@/lib/domain/dimensions";
import { DARK_INK, LIGHT_INK, type Ink } from "@/lib/domain/ink";
import type { Vec3 } from "@/lib/domain/layout";
import type { Unit } from "@/lib/state/configurator-store";
import { MM } from "./boardGeometry";

const INK_HEX = { light: LIGHT_INK, dark: DARK_INK };
const INK = { light: new THREE.Color(LIGHT_INK), dark: new THREE.Color(DARK_INK) };
const HEAD_INK = { light: new THREE.Color(LIGHT_INK), dark: new THREE.Color(0x275bd3) };
const GUIDE = { light: new THREE.Color(0xf6d423), dark: new THREE.Color(0xb88a00) };
const OPPOSITE = { light: "dark", dark: "light" } as const;
const HEAD = 38 * MM;
const OVERALL_HEAD = 56 * MM;
const HEAD_HALF_WIDTH = 0.42;
const WITNESS_TINT = 0.55;
const IDLE_HALF = 44 * MM;
const HOVER_HALF = 78 * MM;
const DASH = { dashed: true, dashSize: 16 * MM, gapSize: 12 * MM };

const toMetres = (point: Vec3) => new THREE.Vector3(...point).multiplyScalar(MM);

const formatLength = (mm: number, unit: Unit) =>
  unit === "mm" ? `${Math.round(mm)}` : `${(mm / 10).toFixed(1)}`;

const OVERLAY = { depthTest: false, transparent: true, toneMapped: false, vertexColors: true };

const lineMaterial = (parameters: LineMaterialParameters) => new LineMaterial({ ...OVERLAY, ...parameters });

interface Span {
  start: THREE.Vector3;
  end: THREE.Vector3;
  center: THREE.Vector3;
  direction: THREE.Vector3;
  spread: THREE.Vector3;
  offset: THREE.Vector3;
  half: number;
}

interface Handle {
  id: string;
  span: Span;
  ink: Ink;
  shown: number;
  open: boolean;
  element: HTMLElement;
}

function spanOf(dimension: Dimension): Span {
  const offset = toMetres(dimension.offset);
  const start = toMetres(dimension.from).add(offset);
  const end = toMetres(dimension.to).add(offset);
  const direction = end.clone().sub(start);
  const half = direction.length() / 2;
  direction.normalize();
  const spread =
    offset.lengthSq() > 0
      ? offset.clone().normalize()
      : new THREE.Vector3(dimension.axis === "x" ? 0 : 1, dimension.axis === "x" ? 1 : 0, 0);
  return { start, end, center: start.clone().lerp(end, 0.5), direction, spread, offset, half };
}

interface Head {
  tip: THREE.Vector3;
  base: THREE.Vector3;
  corners: [THREE.Vector3, THREE.Vector3];
}

function headsOf({ center, direction, spread }: Span, half: number, maxHead: number): [Head, Head] {
  const length = Math.min(maxHead, half * 0.68);
  const side = spread.clone().multiplyScalar(length * HEAD_HALF_WIDTH);
  const head = (sign: number): Head => {
    const tip = center.clone().addScaledVector(direction, half * sign);
    const base = tip.clone().addScaledVector(direction, -sign * length);
    return { tip, base, corners: [base.clone().add(side), base.clone().sub(side)] };
  };
  return [head(-1), head(1)];
}

class Vertices {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];

  add(points: THREE.Vector3[], color: THREE.Color, tint = 1): void {
    for (const point of points) {
      this.positions.push(point.x, point.y, point.z);
      this.colors.push(color.r * tint, color.g * tint, color.b * tint);
    }
  }

  toSegments(lines: LineSegments2): void {
    lines.geometry.dispose();
    lines.visible = this.positions.length > 0;
    if (!lines.visible) return;
    lines.geometry = new LineSegmentsGeometry();
    lines.geometry.setPositions(this.positions);
    lines.geometry.setColors(this.colors);
    if (lines.material.dashed) lines.computeLineDistances();
  }

  toTriangles(mesh: THREE.Mesh): void {
    mesh.geometry.dispose();
    mesh.visible = this.positions.length > 0;
    if (!mesh.visible) return;
    mesh.geometry = new THREE.BufferGeometry();
    mesh.geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    mesh.geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
  }
}

/**
 * Dimension lines and their labels. Fixed dimensions are static; on-demand ones sit as a
 * dashed guide with a small double arrow that grows on hover and, once clicked, runs to
 * both ends and reveals its label.
 */
export class DimensionOverlay {
  readonly group = new THREE.Group();

  private readonly labels = new THREE.Group();
  private readonly guide = new LineSegments2(new LineSegmentsGeometry(), lineMaterial({ linewidth: 2.5, ...DASH }));
  private readonly outline = new LineSegments2(new LineSegmentsGeometry(), lineMaterial({ linewidth: 6 }));
  private readonly lines = new LineSegments2(new LineSegmentsGeometry(), lineMaterial({ linewidth: 2.5 }));
  private readonly heads = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ ...OVERLAY, side: THREE.DoubleSide }),
  );

  private fixed: { dimension: Dimension; span: Span; ink: Ink }[] = [];
  private handles: Handle[] = [];
  private hovered: Handle | null = null;
  private readonly openIds = new Set<string>();

  constructor() {
    this.layers.forEach((layer, index) => {
      layer.renderOrder = 7 + index;
      layer.visible = false;
    });
    this.group.add(...this.layers, this.labels);
  }

  private get layers() {
    return [this.guide, this.outline, this.lines, this.heads];
  }

  get hovering(): boolean {
    return this.hovered !== null;
  }

  update(dimensions: Dimension[], unit: Unit, inks: Record<DimensionSurface, Ink>): void {
    this.labels.clear();
    this.fixed = [];
    this.handles = [];
    this.hovered = null;

    for (const dimension of dimensions) {
      const span = spanOf(dimension);
      const ink = inks[dimension.surface];
      const element = document.createElement("div");
      element.className = `dim-label dim-label--${dimension.label} dim-label--ink-${ink.tone}`;
      element.style.setProperty("--dim-ink", INK_HEX[ink.tone]);
      if (dimension.kind === "overall") element.classList.add("dim-label--overall");
      element.textContent = formatLength(dimensionLength(dimension), unit);
      const suffix = document.createElement("span");
      suffix.textContent = unit;
      element.appendChild(suffix);

      const label = new CSS2DObject(element);
      if (dimension.label === "beside") label.center.set(0, 0.5);
      if (dimension.label === "above") label.center.set(0.5, 1);
      label.position.copy(span.center);
      this.labels.add(label);

      if (dimension.kind !== "onDemand") {
        this.fixed.push({ dimension, span, ink });
        continue;
      }
      const open = this.openIds.has(dimension.id);
      element.classList.toggle("dim-label--collapsed", !open);
      this.handles.push({
        id: dimension.id,
        span,
        ink,
        shown: open ? span.half : this.restingHalf(span, false),
        open,
        element,
      });
    }

    this.rebuildLines();
  }

  /** `x` and `y` are pixels from the top-left corner of the viewport. Returns whether the hover changed. */
  hover(
    pointer: { x: number; y: number; radius: number } | null,
    camera: THREE.Camera,
    width: number,
    height: number,
  ): boolean {
    let hovered: Handle | null = null;
    if (pointer && this.group.visible) {
      const project = (point: THREE.Vector3) => {
        const ndc = point.clone().applyMatrix4(this.group.matrixWorld).project(camera);
        return ndc.z > 1 ? null : new THREE.Vector2((ndc.x * 0.5 + 0.5) * width, (0.5 - ndc.y * 0.5) * height);
      };
      const cursor = new THREE.Vector2(pointer.x, pointer.y);
      let nearest = pointer.radius;

      for (const handle of this.handles) {
        const { center, direction } = handle.span;
        const a = project(center.clone().addScaledVector(direction, -handle.shown));
        const b = project(center.clone().addScaledVector(direction, handle.shown));
        if (!a || !b) continue;
        const along = b.clone().sub(a);
        const t = THREE.MathUtils.clamp(cursor.clone().sub(a).dot(along) / Math.max(along.lengthSq(), 1e-6), 0, 1);
        const distance = a.addScaledVector(along, t).distanceTo(cursor);
        if (distance <= nearest) {
          nearest = distance;
          hovered = handle;
        }
      }
    }
    if (hovered === this.hovered) return false;
    this.hovered = hovered;
    return true;
  }

  toggleHovered(): boolean {
    const handle = this.hovered;
    if (!handle) return false;
    handle.open = !handle.open;
    if (handle.open) this.openIds.add(handle.id);
    else this.openIds.delete(handle.id);
    return true;
  }

  /** Advances the open/close animation. Returns whether anything moved. */
  tick(seconds: number): boolean {
    let moved = false;
    for (const handle of this.handles) {
      const target = handle.open ? handle.span.half : this.restingHalf(handle.span, handle === this.hovered);
      const gap = target - handle.shown;
      if (gap !== 0) {
        handle.shown = Math.abs(gap) < 0.4 * MM ? target : handle.shown + gap * (1 - Math.exp(-seconds * 16));
        moved = true;
      }
      handle.element.classList.toggle(
        "dim-label--collapsed",
        !(handle.open && handle.shown > handle.span.half * 0.8),
      );
    }
    if (moved) this.rebuildLines();
    return moved;
  }

  dispose(): void {
    this.labels.clear();
    for (const layer of this.layers) {
      layer.geometry.dispose();
      layer.material.dispose();
    }
  }

  private restingHalf(span: Span, hovered: boolean): number {
    return hovered ? Math.min(HOVER_HALF, span.half * 0.8) : Math.min(IDLE_HALF, span.half * 0.45);
  }

  private rebuildLines(): void {
    const lines = new Vertices();
    const outline = new Vertices();
    const guide = new Vertices();
    const heads = new Vertices();

    const arrow = (span: Span, half: number, maxHead: number, ink: Ink) => {
      const [first, last] = headsOf(span, half, maxHead);
      const casing = INK[OPPOSITE[ink.tone]];
      lines.add([first.base, last.base], INK[ink.tone]);
      if (ink.outline) outline.add([first.base, last.base], casing);
      for (const { tip, corners } of [first, last]) {
        heads.add([tip, ...corners], HEAD_INK[ink.tone]);
        if (ink.outline) outline.add([tip, corners[0], corners[0], corners[1], corners[1], tip], casing);
      }
    };

    for (const { dimension, span, ink } of this.fixed) {
      arrow(span, span.half, dimension.kind === "overall" ? OVERALL_HEAD : HEAD, ink);
      if (span.offset.lengthSq() === 0) continue;
      for (const tip of [span.start, span.end]) {
        lines.add(
          [tip.clone().addScaledVector(span.offset, -0.85), tip.clone().addScaledVector(span.offset, 0.2)],
          INK[ink.tone],
          WITNESS_TINT,
        );
      }
    }

    for (const { span, shown, ink } of this.handles) {
      arrow(span, shown, HEAD, ink);
      if (shown < span.half) guide.add([span.start, span.end], GUIDE[ink.tone]);
    }

    lines.toSegments(this.lines);
    outline.toSegments(this.outline);
    guide.toSegments(this.guide);
    heads.toTriangles(this.heads);
  }
}
