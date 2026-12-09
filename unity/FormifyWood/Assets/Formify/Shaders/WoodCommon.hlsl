#ifndef FORMIFY_WOOD_COMMON_INCLUDED
#define FORMIFY_WOOD_COMMON_INCLUDED

/*
 * Procedural veneer, ported from web/lib/three/shaders/wood.glsl.ts.
 *
 * Function names, their order and every constant are the same as in the GLSL source, so the
 * two files can be read side by side. Each `woodX` uniform there is the `_WoodX` material
 * property here; the including shader declares them (see ProceduralWoodInput.hlsl).
 *
 * `uv` is in metres, U along the grain. `seed` identifies the board. The noise is built on
 * an integer hash, so both engines produce the same pattern from the same inputs.
 * Derivatives are taken before any branch.
 */

struct WoodSample
{
    float3 color;
    float roughness;
    float3 normal;
};

uint woodPcg(uint v)
{
    uint state = v * 747796405u + 2891336453u;
    uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
    return (word >> 22u) ^ word;
}

float woodHash(uint v)
{
    return float(woodPcg(v) >> 8u) * (1.0 / 16777216.0);
}

uint woodCell(float cell)
{
    return uint(int(cell));
}

float woodNoise(float2 p, uint salt)
{
    float2 cell = floor(p);
    float2 f = p - cell;
    float2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    uint x0 = woodCell(cell.x);
    uint y0 = woodCell(cell.y) + salt * 2654435769u;
    uint row0 = woodPcg(y0);
    uint row1 = woodPcg(y0 + 1u);
    return lerp(
        lerp(woodHash(x0 + row0), woodHash(x0 + 1u + row0), w.x),
        lerp(woodHash(x0 + row1), woodHash(x0 + 1u + row1), w.x),
        w.y
    );
}

float woodFbm(float2 p, uint salt)
{
    return (
        woodNoise(p, salt) * 0.5 +
        woodNoise(p * 2.03, salt + 1u) * 0.25 +
        woodNoise(p * 4.01, salt + 2u) * 0.125
    ) / 0.875;
}

// x: signed fibre tone, y: pore coverage
float2 woodDetail(float2 q, uint salt, float2 fade, float early)
{
    float fiber = woodNoise(q * float2(_WoodFiberScale / 60.0, _WoodFiberScale), salt) - 0.5;
    float pore = woodNoise(q * float2(_WoodPoreScale / 14.0, _WoodPoreScale), salt + 1u);
    pore = smoothstep(1.0 - _WoodPoreDensity, 1.15 - _WoodPoreDensity, pore) * early;
    return float2(fiber, pore) * fade;
}

float woodHeight(float2 detail)
{
    return (detail.x * 0.4 * _WoodFiberStrength - detail.y * _WoodPoreStrength) * _WoodBump;
}

WoodSample sampleWood(float2 uv, float seed)
{
    uint board = uint(seed * 4096.0 + 0.5);
    float2 footprint = fwidth(uv);
    float2 p = uv + float2(woodHash(board + 101u) * 4.0, woodHash(board + 202u));

    float leafCoord = p.y / _WoodLeafWidth;
    float leafIndex = floor(leafCoord);
    float leafPos = leafCoord - leafIndex;
    uint leaf = woodPcg(woodCell(leafIndex) + board * 7919u);
    float mirrored = step(0.25, frac(leafIndex * 0.5));
    float2 q = float2(
        p.x + woodHash(leaf + 1u) * 6.0 * _WoodMatch,
        lerp(leafPos, 1.0 - leafPos, mirrored) * _WoodLeafWidth
    );

    float sweep = woodNoise(float2(q.x * 0.6, 0.5), board + 11u) - 0.5;
    float pith =
        lerp(-0.45, 0.5 * _WoodLeafWidth, _WoodCrown) +
        (woodHash(leaf + 2u) - 0.5) * 2.2 * _WoodLeafWidth * _WoodMatch +
        sweep * 0.08 * _WoodCrown;
    float depth =
        0.02 + woodHash(board + 303u) * 0.03 + woodHash(leaf + 3u) * 0.04 * _WoodMatch + _WoodTaper * uv.x;
    float wobble =
        woodFbm(q * float2(1.6, 7.0), board + 23u) - 0.5 +
        (woodNoise(q * float2(9.0, 120.0), board + 27u) - 0.5) * 0.12;
    float offset = q.y - pith;
    float radius = sqrt(offset * offset + depth * depth) + wobble * _WoodRingDistortion;

    float t = radius * _WoodRingScale;
    t += (woodNoise(float2(t * 0.21, 0.5), board + 31u) - 0.5) * 1.5;
    float ringFootprint = fwidth(t);
    float ringIndex = floor(t);
    float ringPos = t - ringIndex;
    float edge = clamp(ringFootprint * 1.5, 0.08, 0.5);
    float late = pow(ringPos, _WoodRingSharpness) * (1.0 - smoothstep(1.0 - edge, 1.0, ringPos));
    late *= lerp(0.5, 1.0, woodHash(woodCell(ringIndex) + board * 131u + 7u));
    float ringMean = 0.75 / (_WoodRingSharpness + 1.0);
    float grain = lerp(ringMean, late, 1.0 - smoothstep(0.3, 0.9, ringFootprint));
    float band = (woodNoise(float2(t * 0.13, 0.5), board + 41u) - 0.5) * (1.0 - smoothstep(2.0, 6.0, ringFootprint));
    float early = lerp(0.3, 1.0, 1.0 - smoothstep(0.0, 0.55, ringPos));

    float mottle = woodNoise(q * float2(1.3, 11.0), board + 51u) - 0.5;
    float streakFade = 1.0 - smoothstep(0.25, 0.7, footprint.y * _WoodFiberScale * 0.25);
    float streak = 0.0;
    if (streakFade > 0.0)
    {
        streak = (woodNoise(q * float2(_WoodFiberScale / 240.0, _WoodFiberScale * 0.25), board + 61u) - 0.5) * streakFade;
    }

    float2 fade = 1.0 - smoothstep(0.25, 0.7, float2(
        max(footprint.y * _WoodFiberScale, footprint.x * _WoodFiberScale / 60.0),
        max(footprint.y * _WoodPoreScale, footprint.x * _WoodPoreScale / 14.0)
    ));
    float2 detail = float2(0.0, 0.0);
    float3 normal = float3(0.0, 0.0, 1.0);
    if (fade.x + fade.y > 0.0)
    {
        float2 e = max(footprint, 0.00015);
        detail = woodDetail(q, board + 71u, fade, early);
        float h = woodHeight(detail);
        float hu = woodHeight(woodDetail(q + float2(e.x, 0.0), board + 71u, fade, early));
        float hv = woodHeight(woodDetail(q + float2(0.0, e.y), board + 71u, fade, early));
        normal = normalize(float3((h - hu) / e.x, (h - hv) / e.y * (1.0 - 2.0 * mirrored), 1.0));
    }

    float darkness =
        0.15 +
        (grain + band * 0.7) * _WoodRingContrast +
        mottle * _WoodMottle +
        (streak + detail.x) * _WoodFiberStrength;
    float3 color = lerp(_WoodColorLight.rgb, _WoodColorDark.rgb, clamp(darkness, 0.0, 1.0));
    float tone = (woodHash(leaf + 4u) - 0.5) * lerp(0.35, 1.0, _WoodMatch) + (woodHash(board + 404u) - 0.5) * 0.5;
    color *= 1.0 + tone * _WoodToneVariation;
    color *= 1.0 - detail.y * _WoodPoreStrength * 0.55;

    float seamWidth = max(footprint.y, 0.0005);
    float seamDistance = min(leafPos, 1.0 - leafPos) * _WoodLeafWidth;
    float seam = (1.0 - smoothstep(0.0, seamWidth, seamDistance)) * min(1.0, 0.0005 / seamWidth);
    color *= 1.0 - seam * _WoodSeam;

    WoodSample wood;
    wood.color = color;
    wood.roughness = clamp(
        _WoodRoughness +
            detail.y * _WoodPoreStrength * 0.3 +
            detail.x * _WoodFiberStrength * 0.2 -
            (grain - ringMean) * _WoodRingContrast * 0.15,
        0.05,
        1.0
    );
    wood.normal = normal;
    return wood;
}

#endif
