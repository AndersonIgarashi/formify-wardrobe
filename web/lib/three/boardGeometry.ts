import * as THREE from "three";
import type { Axis, Board } from "@/lib/domain/layout";

export const MM = 0.001;

const AXIS_INDEX: Record<Axis, number> = { x: 0, y: 1, z: 2 };

function seedOf(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 20) / 4096;
}

/**
 * Merges boards into one geometry in metres. `uv` is in metres too, with U running along
 * the grain: on the faces that contain the grain axis U follows it, and on the two end
 * faces U follows the longer edge, the way edge banding is applied. `seed` is a multiple of
 * 1/4096 so the shader can turn it back into an integer after interpolation.
 */
export function buildBoardsGeometry(boards: Board[]): THREE.BufferGeometry {
  const vertexCount = boards.length * 24;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const seeds = new Float32Array(vertexCount);
  const indices = new (vertexCount > 65535 ? Uint32Array : Uint16Array)(boards.length * 36);

  let vertex = 0;
  let index = 0;
  const point = [0, 0, 0];

  for (const board of boards) {
    const grain = AXIS_INDEX[board.grain];
    const seed = seedOf(board.id);

    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3;
      const c = (a + 2) % 3;
      const longer = board.max[b] - board.min[b] >= board.max[c] - board.min[c] ? b : c;
      const uAxis = grain === b || grain === c ? grain : longer;
      const vAxis = uAxis === b ? c : b;

      for (const sign of [1, -1]) {
        const corners = sign > 0 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]];
        for (const [tb, tc] of corners) {
          point[a] = sign > 0 ? board.max[a] : board.min[a];
          point[b] = tb ? board.max[b] : board.min[b];
          point[c] = tc ? board.max[c] : board.min[c];
          positions[vertex * 3] = point[0] * MM;
          positions[vertex * 3 + 1] = point[1] * MM;
          positions[vertex * 3 + 2] = point[2] * MM;
          normals[vertex * 3 + a] = sign;
          uvs[vertex * 2] = (point[uAxis] - board.min[uAxis]) * MM;
          uvs[vertex * 2 + 1] = (point[vAxis] - board.min[vAxis]) * MM;
          seeds[vertex] = seed;
          vertex++;
        }
        const first = vertex - 4;
        indices.set([first, first + 1, first + 2, first, first + 2, first + 3], index);
        index += 6;
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute("seed", new THREE.BufferAttribute(seeds, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
