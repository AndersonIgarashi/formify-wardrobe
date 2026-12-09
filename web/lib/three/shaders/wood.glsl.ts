export const WOOD_VERTEX_PARS = /* glsl */ `
attribute float seed;
varying vec2 vWoodUv;
varying float vWoodSeed;
`;

export const WOOD_VERTEX_MAIN = /* glsl */ `
vWoodUv = uv;
vWoodSeed = seed;
`;

/*
 * Procedural veneer. `uv` is in metres, U along the grain. `seed` identifies the board.
 *
 * A veneer leaf is a flat slice of a log, so growth rings show up as the distance from
 * each point of the slice to the pith: sqrt(offset² + depth²). `crown` moves the pith from
 * far outside the leaf (quarter cut, straight lines) to its centre (crown cut, cathedrals),
 * and `taper` makes the slice sink deeper along the grain, which is what closes the arches.
 * Leaves repeat across V: mirrored copies of one pattern when `match` is 0 (book-match),
 * unrelated planks when it is 1.
 *
 * Everything is integer-hash value noise, so the HLSL port in the Unity project produces
 * the same pattern. Derivatives are taken before any branch.
 */
export const WOOD_FRAGMENT_PARS = /* glsl */ `
uniform vec3 woodColorLight;
uniform vec3 woodColorDark;
uniform float woodRingScale;
uniform float woodRingContrast;
uniform float woodRingSharpness;
uniform float woodRingDistortion;
uniform float woodTaper;
uniform float woodCrown;
uniform float woodLeafWidth;
uniform float woodMatch;
uniform float woodSeam;
uniform float woodToneVariation;
uniform float woodFiberStrength;
uniform float woodFiberScale;
uniform float woodMottle;
uniform float woodPoreStrength;
uniform float woodPoreScale;
uniform float woodPoreDensity;
uniform float woodRoughness;
uniform float woodBump;

varying vec2 vWoodUv;
varying float vWoodSeed;

struct WoodSample {
  vec3 color;
  float roughness;
  vec3 normal;
};

uint woodPcg(uint v) {
  uint state = v * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

float woodHash(uint v) {
  return float(woodPcg(v) >> 8u) * (1.0 / 16777216.0);
}

uint woodCell(float cell) {
  return uint(int(cell));
}

float woodNoise(vec2 p, uint salt) {
  vec2 cell = floor(p);
  vec2 f = p - cell;
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  uint x0 = woodCell(cell.x);
  uint y0 = woodCell(cell.y) + salt * 2654435769u;
  uint row0 = woodPcg(y0);
  uint row1 = woodPcg(y0 + 1u);
  return mix(
    mix(woodHash(x0 + row0), woodHash(x0 + 1u + row0), w.x),
    mix(woodHash(x0 + row1), woodHash(x0 + 1u + row1), w.x),
    w.y
  );
}

float woodFbm(vec2 p, uint salt) {
  return (
    woodNoise(p, salt) * 0.5 +
    woodNoise(p * 2.03, salt + 1u) * 0.25 +
    woodNoise(p * 4.01, salt + 2u) * 0.125
  ) / 0.875;
}

// x: signed fibre tone, y: pore coverage
vec2 woodDetail(vec2 q, uint salt, vec2 fade, float early) {
  float fiber = woodNoise(q * vec2(woodFiberScale / 60.0, woodFiberScale), salt) - 0.5;
  float pore = woodNoise(q * vec2(woodPoreScale / 14.0, woodPoreScale), salt + 1u);
  pore = smoothstep(1.0 - woodPoreDensity, 1.15 - woodPoreDensity, pore) * early;
  return vec2(fiber, pore) * fade;
}

float woodHeight(vec2 detail) {
  return (detail.x * 0.4 * woodFiberStrength - detail.y * woodPoreStrength) * woodBump;
}

WoodSample sampleWood(vec2 uv, float seed) {
  uint board = uint(seed * 4096.0 + 0.5);
  vec2 footprint = fwidth(uv);
  vec2 p = uv + vec2(woodHash(board + 101u) * 4.0, woodHash(board + 202u));

  float leafCoord = p.y / woodLeafWidth;
  float leafIndex = floor(leafCoord);
  float leafPos = leafCoord - leafIndex;
  uint leaf = woodPcg(woodCell(leafIndex) + board * 7919u);
  float mirrored = step(0.25, fract(leafIndex * 0.5));
  vec2 q = vec2(
    p.x + woodHash(leaf + 1u) * 6.0 * woodMatch,
    mix(leafPos, 1.0 - leafPos, mirrored) * woodLeafWidth
  );

  float sweep = woodNoise(vec2(q.x * 0.6, 0.5), board + 11u) - 0.5;
  float pith =
    mix(-0.45, 0.5 * woodLeafWidth, woodCrown) +
    (woodHash(leaf + 2u) - 0.5) * 2.2 * woodLeafWidth * woodMatch +
    sweep * 0.08 * woodCrown;
  float depth =
    0.02 + woodHash(board + 303u) * 0.03 + woodHash(leaf + 3u) * 0.04 * woodMatch + woodTaper * uv.x;
  float wobble =
    woodFbm(q * vec2(1.6, 7.0), board + 23u) - 0.5 +
    (woodNoise(q * vec2(9.0, 120.0), board + 27u) - 0.5) * 0.12;
  float offset = q.y - pith;
  float radius = sqrt(offset * offset + depth * depth) + wobble * woodRingDistortion;

  float t = radius * woodRingScale;
  t += (woodNoise(vec2(t * 0.21, 0.5), board + 31u) - 0.5) * 1.5;
  float ringFootprint = fwidth(t);
  float ringIndex = floor(t);
  float ringPos = t - ringIndex;
  float edge = clamp(ringFootprint * 1.5, 0.08, 0.5);
  float late = pow(ringPos, woodRingSharpness) * (1.0 - smoothstep(1.0 - edge, 1.0, ringPos));
  late *= mix(0.5, 1.0, woodHash(woodCell(ringIndex) + board * 131u + 7u));
  float ringMean = 0.75 / (woodRingSharpness + 1.0);
  float grain = mix(ringMean, late, 1.0 - smoothstep(0.3, 0.9, ringFootprint));
  float band = (woodNoise(vec2(t * 0.13, 0.5), board + 41u) - 0.5) * (1.0 - smoothstep(2.0, 6.0, ringFootprint));
  float early = mix(0.3, 1.0, 1.0 - smoothstep(0.0, 0.55, ringPos));

  float mottle = woodNoise(q * vec2(1.3, 11.0), board + 51u) - 0.5;
  float streakFade = 1.0 - smoothstep(0.25, 0.7, footprint.y * woodFiberScale * 0.25);
  float streak = 0.0;
  if (streakFade > 0.0) {
    streak = (woodNoise(q * vec2(woodFiberScale / 240.0, woodFiberScale * 0.25), board + 61u) - 0.5) * streakFade;
  }

  vec2 fade = 1.0 - smoothstep(vec2(0.25), vec2(0.7), vec2(
    max(footprint.y * woodFiberScale, footprint.x * woodFiberScale / 60.0),
    max(footprint.y * woodPoreScale, footprint.x * woodPoreScale / 14.0)
  ));
  vec2 detail = vec2(0.0);
  vec3 normal = vec3(0.0, 0.0, 1.0);
  if (fade.x + fade.y > 0.0) {
    vec2 e = max(footprint, vec2(0.00015));
    detail = woodDetail(q, board + 71u, fade, early);
    float h = woodHeight(detail);
    float hu = woodHeight(woodDetail(q + vec2(e.x, 0.0), board + 71u, fade, early));
    float hv = woodHeight(woodDetail(q + vec2(0.0, e.y), board + 71u, fade, early));
    normal = normalize(vec3((h - hu) / e.x, (h - hv) / e.y * (1.0 - 2.0 * mirrored), 1.0));
  }

  float darkness =
    0.15 +
    (grain + band * 0.7) * woodRingContrast +
    mottle * woodMottle +
    (streak + detail.x) * woodFiberStrength;
  vec3 color = mix(woodColorLight, woodColorDark, clamp(darkness, 0.0, 1.0));
  float tone = (woodHash(leaf + 4u) - 0.5) * mix(0.35, 1.0, woodMatch) + (woodHash(board + 404u) - 0.5) * 0.5;
  color *= 1.0 + tone * woodToneVariation;
  color *= 1.0 - detail.y * woodPoreStrength * 0.55;

  float seamWidth = max(footprint.y, 0.0005);
  float seamDistance = min(leafPos, 1.0 - leafPos) * woodLeafWidth;
  float seam = (1.0 - smoothstep(0.0, seamWidth, seamDistance)) * min(1.0, 0.0005 / seamWidth);
  color *= 1.0 - seam * woodSeam;

  WoodSample wood;
  wood.color = color;
  wood.roughness = clamp(
    woodRoughness +
      detail.y * woodPoreStrength * 0.3 +
      detail.x * woodFiberStrength * 0.2 -
      (grain - ringMean) * woodRingContrast * 0.15,
    0.05,
    1.0
  );
  wood.normal = normal;
  return wood;
}

vec3 woodPerturbNormal(vec3 surfaceNormal, vec3 viewPosition, vec2 uv, vec3 tangentNormal) {
  vec3 q0 = dFdx(viewPosition);
  vec3 q1 = dFdy(viewPosition);
  vec2 st0 = dFdx(uv);
  vec2 st1 = dFdy(uv);
  vec3 q1perp = cross(q1, surfaceNormal);
  vec3 q0perp = cross(surfaceNormal, q0);
  vec3 tangent = q1perp * st0.x + q0perp * st1.x;
  vec3 bitangent = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(tangent, tangent), dot(bitangent, bitangent));
  float scale = det == 0.0 ? 0.0 : inversesqrt(det);
  return normalize(mat3(tangent * scale, bitangent * scale, surfaceNormal) * tangentNormal);
}
`;

export const WOOD_FRAGMENT_COLOR = /* glsl */ `
WoodSample wood = sampleWood(vWoodUv, vWoodSeed);
diffuseColor.rgb *= wood.color;
`;

export const WOOD_FRAGMENT_ROUGHNESS = /* glsl */ `
roughnessFactor = wood.roughness;
`;

export const WOOD_FRAGMENT_NORMAL = /* glsl */ `
normal = woodPerturbNormal(normal, -vViewPosition, vWoodUv, wood.normal);
`;
