#ifndef FORMIFY_PROCEDURAL_WOOD_INPUT_INCLUDED
#define FORMIFY_PROCEDURAL_WOOD_INPUT_INCLUDED

#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

// Every pass includes this file, so they all see the same buffer and the SRP Batcher accepts the shader.
CBUFFER_START(UnityPerMaterial)
    float4 _WoodColorLight;
    float4 _WoodColorDark;
    float _WoodRingScale;
    float _WoodRingContrast;
    float _WoodRingSharpness;
    float _WoodRingDistortion;
    float _WoodTaper;
    float _WoodCrown;
    float _WoodLeafWidth;
    float _WoodMatch;
    float _WoodSeam;
    float _WoodToneVariation;
    float _WoodFiberStrength;
    float _WoodFiberScale;
    float _WoodMottle;
    float _WoodPoreStrength;
    float _WoodPoreScale;
    float _WoodPoreDensity;
    float _WoodRoughness;
    float _WoodBump;
    float _WoodClearcoat;
    float _WoodClearcoatRoughness;
CBUFFER_END

#include "WoodCommon.hlsl"

#endif
