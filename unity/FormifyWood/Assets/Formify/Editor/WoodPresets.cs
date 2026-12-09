using System;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEngine;

namespace Formify.Wood.Editor
{
    [Serializable]
    public class MaterialCatalog
    {
        public int version;
        public MaterialPreset[] materials;
    }

    [Serializable]
    public class MaterialPreset
    {
        public string id;
        public string name;
        public string kind;
        public float pricePerM2;
        public WoodParams wood;
    }

    /// <summary>Same keys as WoodParamsSchema in web/lib/domain/materials.ts.</summary>
    [Serializable]
    public class WoodParams
    {
        public string colorLight;
        public string colorDark;
        public float ringScale;
        public float ringContrast;
        public float ringSharpness;
        public float ringDistortion;
        public float taper;
        public float crown;
        public float leafWidth;
        public float match;
        public float seam;
        public float toneVariation;
        public float fiberStrength;
        public float fiberScale;
        public float mottle;
        public float poreStrength;
        public float poreScale;
        public float poreDensity;
        public float roughness;
        public float bump;
        public float clearcoat;
        public float clearcoatRoughness;
    }

    /// <summary>
    /// Turns the web app's material catalog into Unity materials. The JSON stays in the web
    /// project, so there is one file to edit; the generated materials are committed so the
    /// Unity project opens on its own.
    /// </summary>
    public static class WoodPresets
    {
        public const string ShaderName = "Formify/Procedural Wood";
        public const string MaterialFolder = "Assets/Formify/Materials";

        static string CatalogPath =>
            Path.GetFullPath(Path.Combine(Application.dataPath, "../../../web/data/wood-presets.json"));

        public static MaterialCatalog LoadCatalog()
        {
            var catalog = JsonUtility.FromJson<MaterialCatalog>(File.ReadAllText(CatalogPath));
            if (catalog.version != 1) throw new InvalidDataException($"Unsupported catalog version {catalog.version}");
            return catalog;
        }

        public static string MaterialPath(string id) => $"{MaterialFolder}/{id}.mat";

        public static Material Find(string id) => AssetDatabase.LoadAssetAtPath<Material>(MaterialPath(id));

        public static Material[] All() =>
            LoadCatalog().materials.Select(preset => Find(preset.id)).Where(material => material != null).ToArray();

        [MenuItem("Formify/Import Wood Presets")]
        public static void Import()
        {
            Shader shader = Shader.Find(ShaderName);
            if (shader == null) throw new InvalidOperationException($"Shader {ShaderName} not found");
            Directory.CreateDirectory(MaterialFolder);

            MaterialCatalog catalog = LoadCatalog();
            foreach (MaterialPreset preset in catalog.materials)
            {
                Material material = Find(preset.id);
                if (material == null)
                {
                    material = new Material(shader);
                    AssetDatabase.CreateAsset(material, MaterialPath(preset.id));
                }
                material.shader = shader;
                Apply(material, preset.wood);
                EditorUtility.SetDirty(material);
            }

            AssetDatabase.SaveAssets();
            Debug.Log($"Imported {catalog.materials.Length} wood presets from {CatalogPath}");
        }

        /// <summary>The rule the web app uses for its uniforms: key "ringScale" drives "_WoodRingScale".</summary>
        public static void Apply(Material material, WoodParams wood)
        {
            foreach (FieldInfo field in typeof(WoodParams).GetFields())
            {
                string property = $"_Wood{char.ToUpperInvariant(field.Name[0])}{field.Name.Substring(1)}";
                if (!material.HasProperty(property))
                {
                    throw new InvalidOperationException($"{material.shader.name} has no property {property}");
                }

                object value = field.GetValue(wood);
                if (value is float number) material.SetFloat(property, number);
                else material.SetColor(property, ParseColor((string)value));
            }
        }

        public static Color ParseColor(string hex)
        {
            if (!ColorUtility.TryParseHtmlString(hex, out Color color)) throw new FormatException($"Not a colour: {hex}");
            return color;
        }
    }
}
