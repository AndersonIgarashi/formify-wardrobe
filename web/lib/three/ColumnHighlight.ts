import * as THREE from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import type { WardrobeLayout } from "@/lib/domain/layout";
import { columnCell } from "@/lib/domain/picking";
import { SELECTION_COLOR } from "@/lib/theme";
import { MM } from "./boardGeometry";

const CLEARANCE = 4;
const FLOOR_GAP = 2;

interface Look {
  linewidth: number;
  edges: number;
  hiddenEdges: number;
  fill: number;
}

const SELECTED: Look = { linewidth: 2.5, edges: 1, hiddenEdges: 0.3, fill: 0.07 };
const HOVERED: Look = { linewidth: 1.5, edges: 0.7, hiddenEdges: 0, fill: 0.04 };

/**
 * A tinted box around the selected column and a lighter one around the column under the
 * pointer. Edges behind the wardrobe are drawn faint instead of being left out, so the box
 * reads as a volume from any angle.
 */
export class ColumnHighlight {
  readonly group = new THREE.Group();

  private readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly edges = new LineSegmentsGeometry();
  private readonly selected: THREE.Group;
  private readonly hovered: THREE.Group;

  constructor() {
    const corners = new THREE.EdgesGeometry(this.box);
    this.edges.fromEdgesGeometry(corners);
    corners.dispose();
    this.selected = this.marker(SELECTED);
    this.hovered = this.marker(HOVERED);
    this.group.add(this.hovered, this.selected);
  }

  update(layout: WardrobeLayout, selectedId: string | null, hoveredId: string | null): void {
    this.place(this.selected, layout, selectedId);
    this.place(this.hovered, layout, hoveredId === selectedId ? null : hoveredId);
  }

  private marker(look: Look): THREE.Group {
    const overlay = { color: SELECTION_COLOR, transparent: true, depthWrite: false, toneMapped: false };
    const marker = new THREE.Group();
    const layers = [
      new THREE.Mesh(this.box, new THREE.MeshBasicMaterial({ ...overlay, opacity: look.fill })),
      new LineSegments2(
        this.edges,
        new LineMaterial({ ...overlay, linewidth: look.linewidth, opacity: look.hiddenEdges, depthTest: false }),
      ),
      new LineSegments2(this.edges, new LineMaterial({ ...overlay, linewidth: look.linewidth, opacity: look.edges })),
    ];
    layers.forEach((layer, index) => {
      layer.renderOrder = 4 + index;
      layer.visible = layer.material.opacity > 0;
    });
    marker.add(...layers);
    marker.visible = false;
    return marker;
  }

  private place(marker: THREE.Group, layout: WardrobeLayout, columnId: string | null): void {
    const column = layout.columns.find((frame) => frame.id === columnId);
    marker.visible = Boolean(column);
    if (!column) return;

    // Faces on the outside of the wardrobe sit just off the wood so the two do not fight for
    // depth. The faces between columns stay in the middle of the divider, hidden inside it.
    const { min, max } = columnCell(layout, column);
    const [width] = layout.size;
    const low = new THREE.Vector3(min[0] - (min[0] === 0 ? CLEARANCE : 0), FLOOR_GAP, min[2] - CLEARANCE);
    const high = new THREE.Vector3(
      max[0] + (max[0] === width ? CLEARANCE : 0),
      max[1] + CLEARANCE,
      max[2] + CLEARANCE,
    );
    marker.scale.subVectors(high, low).multiplyScalar(MM);
    marker.position.addVectors(low, high).multiplyScalar(MM / 2);
  }
}
