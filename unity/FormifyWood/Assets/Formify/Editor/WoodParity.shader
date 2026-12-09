// Writes the raw outputs of sampleWood for a flat panel, so they can be compared pixel by
// pixel with the same panel rendered by the GLSL version. Used only by ParityCapture.cs.
Shader "Hidden/Formify/Wood Parity"
{
    // Same list as ProceduralWood.shader, so the presets apply to both.
    Properties
    {
        _WoodColorLight("Light tone", Color) = (0.816, 0.682, 0.510, 1)
        _WoodColorDark("Dark tone", Color) = (0.557, 0.396, 0.227, 1)
        _WoodToneVariation("Variation between leaves", Range(0, 1)) = 0.2
        _WoodRingScale("Rings per metre", Range(10, 600)) = 170
        _WoodRingContrast("Contrast", Range(0, 1)) = 0.6
        _WoodRingSharpness("Sharpness", Range(0.5, 8)) = 3.4
        _WoodRingDistortion("Distortion in metres", Range(0, 0.05)) = 0.012
        _WoodCrown("Quarter cut to crown cut", Range(0, 1)) = 0.9
        _WoodTaper("Taper along the grain", Range(0, 0.2)) = 0.035
        _WoodLeafWidth("Leaf width in metres", Range(0.05, 2)) = 0.18
        _WoodMatch("Book match to random planks", Range(0, 1)) = 1
        _WoodSeam("Seam between leaves", Range(0, 1)) = 0.35
        _WoodFiberStrength("Fibre strength", Range(0, 1)) = 0.3
        _WoodFiberScale("Fibres per metre", Range(50, 4000)) = 900
        _WoodMottle("Mottle", Range(0, 1)) = 0.18
        _WoodPoreStrength("Pore strength", Range(0, 1)) = 0.6
        _WoodPoreScale("Pores per metre", Range(50, 8000)) = 2400
        _WoodPoreDensity("Pore density", Range(0, 1)) = 0.32
        _WoodRoughness("Roughness", Range(0, 1)) = 0.58
        _WoodBump("Relief in metres", Range(0, 0.001)) = 0.00012
        _WoodClearcoat("Clear coat", Range(0, 1)) = 0.12
        _WoodClearcoatRoughness("Clear coat roughness", Range(0, 1)) = 0.5
    }

    SubShader
    {
        Pass
        {
            ZTest Always
            ZWrite Off
            Cull Off

            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vertex
            #pragma fragment Fragment

            #include "Assets/Formify/Shaders/ProceduralWoodInput.hlsl"

            float2 _ParitySize;
            float _ParitySeed;
            float _ParityOutput;

            struct Attributes
            {
                float4 positionOS : POSITION;
                float2 uv : TEXCOORD0;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv : TEXCOORD0;
            };

            Varyings Vertex(Attributes input)
            {
                Varyings output;
                output.positionCS = TransformObjectToHClip(input.positionOS.xyz);
                output.uv = input.uv * _ParitySize;
                return output;
            }

            float4 Fragment(Varyings input) : SV_Target
            {
                WoodSample wood = sampleWood(input.uv, _ParitySeed);
                if (_ParityOutput > 1.5) return float4(wood.normal * 0.5 + 0.5, 1.0);
                if (_ParityOutput > 0.5) return float4(wood.roughness, wood.roughness, wood.roughness, 1.0);
                return float4(wood.color, 1.0);
            }
            ENDHLSL
        }
    }
}
