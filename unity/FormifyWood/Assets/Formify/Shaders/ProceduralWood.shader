// Procedural veneer for URP. The pattern comes from WoodCommon.hlsl, a port of the GLSL in the
// web app; lighting, shadows, fog and the clear coat are URP's own (UniversalFragmentPBR).
// Property names map one to one to the keys of web/data/wood-presets.json: key -> _Wood + Key.
Shader "Formify/Procedural Wood"
{
    Properties
    {
        [Header(Tone)]
        [MainColor] _WoodColorLight("Light tone", Color) = (0.816, 0.682, 0.510, 1)
        _WoodColorDark("Dark tone", Color) = (0.557, 0.396, 0.227, 1)
        _WoodToneVariation("Variation between leaves", Range(0, 1)) = 0.2

        [Header(Growth rings)]
        _WoodRingScale("Rings per metre", Range(10, 600)) = 170
        _WoodRingContrast("Contrast", Range(0, 1)) = 0.6
        _WoodRingSharpness("Sharpness", Range(0.5, 8)) = 3.4
        _WoodRingDistortion("Distortion in metres", Range(0, 0.05)) = 0.012

        [Header(Cut)]
        _WoodCrown("Quarter cut to crown cut", Range(0, 1)) = 0.9
        _WoodTaper("Taper along the grain", Range(0, 0.2)) = 0.035
        _WoodLeafWidth("Leaf width in metres", Range(0.05, 2)) = 0.18
        _WoodMatch("Book match to random planks", Range(0, 1)) = 1
        _WoodSeam("Seam between leaves", Range(0, 1)) = 0.35

        [Header(Fibre and pores)]
        _WoodFiberStrength("Fibre strength", Range(0, 1)) = 0.3
        _WoodFiberScale("Fibres per metre", Range(50, 4000)) = 900
        _WoodMottle("Mottle", Range(0, 1)) = 0.18
        _WoodPoreStrength("Pore strength", Range(0, 1)) = 0.6
        _WoodPoreScale("Pores per metre", Range(50, 8000)) = 2400
        _WoodPoreDensity("Pore density", Range(0, 1)) = 0.32

        [Header(Finish)]
        _WoodRoughness("Roughness", Range(0, 1)) = 0.58
        _WoodBump("Relief in metres", Range(0, 0.001)) = 0.00012
        _WoodClearcoat("Clear coat", Range(0, 1)) = 0.12
        _WoodClearcoatRoughness("Clear coat roughness", Range(0, 1)) = 0.5
    }

    SubShader
    {
        Tags
        {
            "RenderType" = "Opaque"
            "RenderPipeline" = "UniversalPipeline"
            "UniversalMaterialType" = "ComplexLit"
            "IgnoreProjector" = "True"
        }

        Pass
        {
            // Clear coat is not in URP's G-buffer, so the material is forward-only like Complex Lit.
            Name "ForwardLit"
            Tags { "LightMode" = "UniversalForwardOnly" }

            HLSLPROGRAM
            #pragma target 3.5

            #pragma vertex WoodForwardVertex
            #pragma fragment WoodForwardFragment

            #define _CLEARCOAT 1

            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
            #pragma multi_compile _ _ADDITIONAL_LIGHTS_VERTEX _ADDITIONAL_LIGHTS
            #pragma multi_compile _ EVALUATE_SH_MIXED EVALUATE_SH_VERTEX
            #pragma multi_compile _ _LIGHT_LAYERS
            #pragma multi_compile _ _CLUSTER_LIGHT_LOOP
            #pragma multi_compile_fragment _ _ADDITIONAL_LIGHT_SHADOWS
            #pragma multi_compile_fragment _ _REFLECTION_PROBE_BLENDING
            #pragma multi_compile_fragment _ _REFLECTION_PROBE_BOX_PROJECTION
            #pragma multi_compile_fragment _ _REFLECTION_PROBE_ATLAS
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            #pragma multi_compile_fragment _ _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH
            #pragma multi_compile_fragment _ _SCREEN_SPACE_OCCLUSION
            #pragma multi_compile_fragment _ _SCREEN_SPACE_IRRADIANCE
            #pragma multi_compile_fragment _ _DBUFFER_MRT1 _DBUFFER_MRT2 _DBUFFER_MRT3
            #pragma multi_compile_fragment _ _LIGHT_COOKIES
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/RenderingLayers.hlsl"

            #pragma multi_compile_fragment _ REFLECTION_PROBE_ROTATION
            #pragma multi_compile_fragment _ DEBUG_DISPLAY
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/ProbeVolumeVariants.hlsl"

            #pragma multi_compile_instancing
            #pragma instancing_options renderinglayer

            #include "ProceduralWoodInput.hlsl"
            #include "ProceduralWoodForwardPass.hlsl"
            ENDHLSL
        }

        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode" = "ShadowCaster" }

            ZWrite On
            ZTest LEqual
            ColorMask 0

            HLSLPROGRAM
            #pragma target 3.5

            #pragma vertex ShadowPassVertex
            #pragma fragment ShadowPassFragment

            #pragma multi_compile_instancing
            #pragma multi_compile_vertex _ _CASTING_PUNCTUAL_LIGHT_SHADOW

            #include "ProceduralWoodInput.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/Shaders/ShadowCasterPass.hlsl"
            ENDHLSL
        }

        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode" = "DepthOnly" }

            ZWrite On
            ColorMask R

            HLSLPROGRAM
            #pragma target 3.5

            #pragma vertex DepthOnlyVertex
            #pragma fragment DepthOnlyFragment

            #pragma multi_compile_instancing

            #include "ProceduralWoodInput.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/Shaders/DepthOnlyPass.hlsl"
            ENDHLSL
        }

        Pass
        {
            // The relief is a tenth of a millimetre deep, so the geometric normal is enough here.
            Name "DepthNormalsOnly"
            Tags { "LightMode" = "DepthNormalsOnly" }

            ZWrite On

            HLSLPROGRAM
            #pragma target 3.5

            #pragma vertex DepthNormalsVertex
            #pragma fragment DepthNormalsFragment

            #pragma multi_compile_fragment _ _GBUFFER_NORMALS_OCT
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/RenderingLayers.hlsl"

            #pragma multi_compile_instancing

            #include "ProceduralWoodInput.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/Shaders/LitDepthNormalsPass.hlsl"
            ENDHLSL
        }
    }

    FallBack "Hidden/Universal Render Pipeline/FallbackError"
}
