using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;

namespace Formify.Wood.Editor
{
    /// <summary>
    /// Builds the showcase scene from code, with the camera, key light and environment of the
    /// web viewer (web/lib/three/WardrobeViewer.ts), so the two renders can be compared.
    /// </summary>
    public static class ShowcaseScene
    {
        public const string ScenePath = "Assets/Scenes/WoodShowcase.unity";
        const string LayoutPath = "Assets/Formify/Data/wardrobe-layout.json";
        const string EnvironmentPath = "Assets/Formify/Environment/RoomEnvironment.exr";
        const string SettingsFolder = "Assets/Formify/Settings";
        const string ToneMappingShader = "Hidden/Formify/Khronos Neutral Tone Mapping";
        const string ToneMappingFeature = "Khronos Neutral Tone Mapping";

        const float FieldOfView = 35;
        const float EnvironmentIntensity = 0.45f;
        const float ShadowOpacity = 0.45f;

        // three.js divides a light's intensity by pi in its Lambert term and URP does not.
        const float KeyLightIntensity = 2.2f / Mathf.PI;

        static readonly Color Background = WoodPresets.ParseColor("#17191c");
        static readonly Vector3 CameraDirection = new Vector3(0.45f, 0.22f, -1).normalized;
        static readonly Vector3 KeyLightOffset = new Vector3(2.5f, 3.5f, -4.5f);

        [MenuItem("Formify/Rebuild Showcase Scene")]
        public static void Build()
        {
            WoodPresets.Import();
            Directory.CreateDirectory(SettingsFolder);

            Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

            var layoutAsset = AssetDatabase.LoadAssetAtPath<TextAsset>(LayoutPath);
            WardrobeLayout layout = WardrobeLayout.Parse(layoutAsset.text);

            var wardrobe = new GameObject("Wardrobe").AddComponent<WardrobeView>();
            wardrobe.Configure(
                layoutAsset,
                WoodPresets.Find(layout.materials.carcass),
                WoodPresets.Find(layout.materials.fronts),
                Metal("DarkMetal", "#24262a", 0.38f),
                Metal("Chrome", "#d4d7db", 0.2f));

            Camera camera = AddCamera();
            Frame(camera, wardrobe.Bounds, 16f / 9f);
            Light keyLight = AddKeyLight(wardrobe.Bounds.center);
            AddFloor();
            ConfigureRenderers();
            ApplyEnvironment(keyLight);

            EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };

            // Bakes the ambient probe and the reflection cubemap from the skybox. Nothing is lightmapped.
            if (!Lightmapping.Bake()) Debug.LogError("Environment lighting bake failed");
            EditorSceneManager.SaveScene(scene);
            AssetDatabase.SaveAssets();
        }

        /// <summary>Port of WardrobeViewer.frameCamera for its first frame.</summary>
        public static void Frame(Camera camera, Bounds bounds, float aspect)
        {
            float halfFov = camera.fieldOfView * Mathf.Deg2Rad / 2;
            float fitHeight = bounds.size.y / 2 / Mathf.Tan(halfFov);
            float fitWidth = bounds.size.x / 2 / (Mathf.Tan(halfFov) * aspect);
            float distance = Mathf.Max(fitHeight, fitWidth) * 1.45f + bounds.size.z / 2;

            camera.transform.position = bounds.center + CameraDirection * distance;
            camera.transform.LookAt(bounds.center);
        }

        static Camera AddCamera()
        {
            var camera = new GameObject("Main Camera") { tag = "MainCamera" }.AddComponent<Camera>();
            camera.fieldOfView = FieldOfView;
            camera.nearClipPlane = 0.05f;
            camera.farClipPlane = 60;
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = Background;
            camera.allowMSAA = true;
            camera.GetUniversalAdditionalCameraData().renderPostProcessing = false;
            return camera;
        }

        static Light AddKeyLight(Vector3 target)
        {
            var light = new GameObject("Key Light").AddComponent<Light>();
            light.type = LightType.Directional;
            light.color = Color.white;
            light.intensity = KeyLightIntensity;
            light.shadows = LightShadows.Soft;
            light.transform.position = target + KeyLightOffset;
            light.transform.LookAt(target);
            return light;
        }

        static void AddFloor()
        {
            GameObject floor = GameObject.CreatePrimitive(PrimitiveType.Plane);
            floor.name = "Shadow Catcher";
            floor.transform.localScale = new Vector3(2, 1, 2);
            Object.DestroyImmediate(floor.GetComponent<Collider>());

            var renderer = floor.GetComponent<MeshRenderer>();
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            renderer.sharedMaterial = Asset(
                $"{WoodPresets.MaterialFolder}/ShadowCatcher.mat",
                () => new Material(Shader.Find("Formify/Shadow Catcher")));
            renderer.sharedMaterial.SetFloat("_Opacity", ShadowOpacity);
        }

        /// <summary>
        /// Makes every renderer of the project end its frame like the web viewer does: no ambient
        /// occlusion, and three.js' tone mapping operator instead of URP's own (the camera runs
        /// without URP post-processing).
        /// </summary>
        static void ConfigureRenderers()
        {
            Material toneMapping = Asset(
                $"{SettingsFolder}/KhronosNeutral.mat",
                () => new Material(Shader.Find(ToneMappingShader)));

            foreach (string guid in AssetDatabase.FindAssets("t:UniversalRendererData", new[] { "Assets" }))
            {
                var renderer = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(AssetDatabase.GUIDToAssetPath(guid));
                foreach (ScriptableRendererFeature feature in renderer.rendererFeatures)
                {
                    if (feature is not ScreenSpaceAmbientOcclusion) continue;
                    feature.SetActive(false);
                    EditorUtility.SetDirty(feature);
                }

                FullScreenPassRendererFeature pass = renderer.rendererFeatures
                    .OfType<FullScreenPassRendererFeature>()
                    .FirstOrDefault(feature => feature.name == ToneMappingFeature);
                if (pass == null) pass = AddFeature<FullScreenPassRendererFeature>(renderer, ToneMappingFeature);

                pass.injectionPoint = FullScreenPassRendererFeature.InjectionPoint.BeforeRenderingPostProcessing;
                pass.fetchColorBuffer = true;
                pass.requirements = ScriptableRenderPassInput.Depth;
                pass.passMaterial = toneMapping;
                pass.passIndex = 0;
                EditorUtility.SetDirty(pass);

                renderer.SetDirty();
                EditorUtility.SetDirty(renderer);
            }
        }

        /// <summary>Adds a feature the way the renderer's inspector does, keeping its private id map in step.</summary>
        static T AddFeature<T>(ScriptableRendererData renderer, string name) where T : ScriptableRendererFeature
        {
            var feature = ScriptableObject.CreateInstance<T>();
            feature.name = name;
            AssetDatabase.AddObjectToAsset(feature, renderer);
            AssetDatabase.TryGetGUIDAndLocalFileIdentifier(feature, out _, out long localId);

            var serialized = new SerializedObject(renderer);
            SerializedProperty features = serialized.FindProperty("m_RendererFeatures");
            SerializedProperty map = serialized.FindProperty("m_RendererFeatureMap");
            features.arraySize++;
            features.GetArrayElementAtIndex(features.arraySize - 1).objectReferenceValue = feature;
            map.arraySize++;
            map.GetArrayElementAtIndex(map.arraySize - 1).longValue = localId;
            serialized.ApplyModifiedPropertiesWithoutUndo();
            return feature;
        }

        static void ApplyEnvironment(Light sun)
        {
            var panorama = AssetDatabase.LoadAssetAtPath<Texture2D>(EnvironmentPath);
            if (panorama == null)
            {
                Debug.LogError($"Missing {EnvironmentPath}: the scene will be lit by the key light only");
                return;
            }

            var importer = (TextureImporter)AssetImporter.GetAtPath(EnvironmentPath);
            if (importer.wrapModeV != TextureWrapMode.Clamp)
            {
                importer.wrapModeU = TextureWrapMode.Repeat;
                importer.wrapModeV = TextureWrapMode.Clamp;
                importer.SaveAndReimport();
            }

            Material skybox = Asset(
                "Assets/Formify/Environment/RoomEnvironment.mat",
                () => new Material(Shader.Find("Skybox/Panoramic")));
            skybox.SetTexture("_MainTex", panorama);
            // Skybox/Panoramic declares _Exposure as [Gamma], so Unity linearises whatever is stored here.
            skybox.SetFloat("_Exposure", Mathf.LinearToGammaSpace(EnvironmentIntensity));
            skybox.SetFloat("_Rotation", 0);
            EditorUtility.SetDirty(skybox);

            string lightingPath = $"{SettingsFolder}/Showcase.lighting";
            Lightmapping.lightingSettings = Asset(
                lightingPath,
                () => new LightingSettings { bakedGI = false, realtimeGI = false });

            RenderSettings.skybox = skybox;
            RenderSettings.sun = sun;
            RenderSettings.ambientMode = AmbientMode.Skybox;
            RenderSettings.ambientIntensity = 1;
            RenderSettings.defaultReflectionMode = DefaultReflectionMode.Skybox;
            RenderSettings.defaultReflectionResolution = 256;
            RenderSettings.reflectionIntensity = 1;
            RenderSettings.fog = false;
        }

        static Material Metal(string name, string hex, float roughness)
        {
            Material material = Asset(
                $"{WoodPresets.MaterialFolder}/{name}.mat",
                () => new Material(Shader.Find("Universal Render Pipeline/Lit")));
            material.SetColor("_BaseColor", WoodPresets.ParseColor(hex));
            material.SetFloat("_Metallic", 1);
            material.SetFloat("_Smoothness", 1 - roughness);

            // The web viewer's hardware casts shadows without receiving them (a three.js mesh's default).
            material.SetFloat("_ReceiveShadows", 0);
            material.EnableKeyword("_RECEIVE_SHADOWS_OFF");
            EditorUtility.SetDirty(material);
            return material;
        }

        static T Asset<T>(string path, System.Func<T> create) where T : Object
        {
            var asset = AssetDatabase.LoadAssetAtPath<T>(path);
            if (asset != null) return asset;
            asset = create();
            AssetDatabase.CreateAsset(asset, path);
            return asset;
        }
    }
}
