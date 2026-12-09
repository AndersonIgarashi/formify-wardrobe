using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Formify.Wood.Editor
{
    /// <summary>
    /// Produces the images docs/UNITY_PORT.md compares with the web app: the lit showcase from
    /// the web viewer's camera, and the raw shader outputs for a flat panel. They go next to the
    /// web's own captures in tools/unity-parity/out, or to -formifyOut &lt;folder&gt; when given.
    /// </summary>
    public static class ParityCapture
    {
        const string ParityShader = "Hidden/Formify/Wood Parity";
        const float PanelSeed = 1234f / 4096f;

        static readonly string[] Outputs = { "color", "roughness", "normal" };

        /// <summary>Panels in metres and pixels: a whole door, where only the rings resolve, and a close-up with fibres, pores and relief.</summary>
        static readonly (string name, Vector2 metres, Vector2Int pixels)[] Panels =
        {
            ("door", new Vector2(2.0f, 0.6f), new Vector2Int(1000, 300)),
            ("closeup", new Vector2(0.24f, 0.12f), new Vector2Int(1200, 600)),
        };

        [MenuItem("Formify/Capture Comparison Images")]
        public static void Capture()
        {
            string folder = OutputFolder();
            Directory.CreateDirectory(folder);
            ShaderUtil.allowAsyncCompilation = false;

            CapturePanels(folder);
            CaptureShowcase(folder);
            Debug.Log($"Comparison images written to {folder}");
        }

        static string OutputFolder()
        {
            string[] arguments = Environment.GetCommandLineArgs();
            int flag = Array.IndexOf(arguments, "-formifyOut");
            return flag >= 0 && flag + 1 < arguments.Length
                ? arguments[flag + 1]
                : Path.GetFullPath(Path.Combine(Application.dataPath, "../../../tools/unity-parity/out"));
        }

        static void CapturePanels(string folder)
        {
            var material = new Material(Shader.Find(ParityShader));
            foreach (MaterialPreset preset in WoodPresets.LoadCatalog().materials.Where(preset => preset.kind == "wood"))
            {
                WoodPresets.Apply(material, preset.wood);
                material.SetFloat("_ParitySeed", PanelSeed);

                foreach ((string name, Vector2 metres, Vector2Int pixels) in Panels)
                {
                    material.SetVector("_ParitySize", metres);
                    for (int output = 0; output < Outputs.Length; output++)
                    {
                        material.SetFloat("_ParityOutput", output);
                        var target = RenderTexture.GetTemporary(
                            pixels.x, pixels.y, 0, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear);
                        Graphics.Blit(null, target, material);
                        Save(target, Path.Combine(folder, $"unity-{preset.id}-{name}-{Outputs[output]}.png"), true);
                        RenderTexture.ReleaseTemporary(target);
                    }
                }
            }
            UnityEngine.Object.DestroyImmediate(material);
        }

        static void CaptureShowcase(string folder)
        {
            EditorSceneManager.OpenScene(ShowcaseScene.ScenePath, OpenSceneMode.Single);
            var wardrobe = UnityEngine.Object.FindFirstObjectByType<WardrobeView>();
            Camera camera = Camera.main;
            Vector2Int size = ShowcaseSize();
            ShowcaseScene.Frame(camera, wardrobe.Bounds, (float)size.x / size.y);

            Material carcass = wardrobe.Carcass;
            Material fronts = wardrobe.Fronts;
            foreach (MaterialPreset preset in WoodPresets.LoadCatalog().materials)
            {
                Material material = WoodPresets.Find(preset.id);
                wardrobe.SetMaterials(material, material);
                foreach (bool doors in new[] { true, false })
                {
                    wardrobe.ShowDoors = doors;
                    Render(camera, size, Path.Combine(folder, $"unity-showcase-{preset.id}-{(doors ? "closed" : "open")}.png"));
                }
            }

            wardrobe.ShowDoors = true;
            wardrobe.SetMaterials(carcass, fronts);
        }

        static Vector2Int ShowcaseSize()
        {
            string[] arguments = Environment.GetCommandLineArgs();
            int flag = Array.IndexOf(arguments, "-formifySize");
            if (flag < 0 || flag + 2 >= arguments.Length) return new Vector2Int(1600, 900);
            return new Vector2Int(int.Parse(arguments[flag + 1]), int.Parse(arguments[flag + 2]));
        }

        static void Render(Camera camera, Vector2Int size, string path)
        {
            var target = new RenderTexture(size.x, size.y, 24, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB)
            {
                antiAliasing = 4,
            };
            camera.targetTexture = target;
            camera.Render();
            camera.targetTexture = null;
            Save(target, path, false);
            target.Release();
            UnityEngine.Object.DestroyImmediate(target);
        }

        static void Save(RenderTexture source, string path, bool linear)
        {
            RenderTexture previous = RenderTexture.active;
            RenderTexture.active = source;
            var image = new Texture2D(source.width, source.height, TextureFormat.RGBA32, false, linear);
            image.ReadPixels(new Rect(0, 0, source.width, source.height), 0, 0);
            image.Apply();
            RenderTexture.active = previous;

            File.WriteAllBytes(path, image.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(image);
        }
    }
}
