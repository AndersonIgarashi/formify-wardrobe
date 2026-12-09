Shader "Hidden/Formify/Khronos Neutral Tone Mapping"
{
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" }

        ZTest Always
        ZWrite Off
        Cull Off

        Pass
        {
            Name "KhronosNeutral"

            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Fragment

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"

            // Khronos PBR Neutral, line by line from three.js' NeutralToneMapping
            // (three/src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js), at exposure 1.
            float3 neutralToneMapping(float3 color)
            {
                const float StartCompression = 0.8 - 0.04;
                const float Desaturation = 0.15;

                float x = min(color.r, min(color.g, color.b));
                float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
                color -= offset;

                float peak = max(color.r, max(color.g, color.b));
                if (peak < StartCompression) return color;

                float d = 1.0 - StartCompression;
                float newPeak = 1.0 - d * d / (peak + d - StartCompression);
                color *= newPeak / peak;

                float g = 1.0 - 1.0 / (Desaturation * (peak - newPeak) + 1.0);
                return lerp(color, newPeak.xxx, g);
            }

            float4 Fragment(Varyings input) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
                float4 color = SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_PointClamp, input.texcoord);

                // three.js tone maps inside each material's shader, so its clear colour is never tone mapped.
                if (SampleSceneDepth(input.texcoord) == UNITY_RAW_FAR_CLIP_VALUE) return color;

                return float4(neutralToneMapping(color.rgb), color.a);
            }
            ENDHLSL
        }
    }
}
