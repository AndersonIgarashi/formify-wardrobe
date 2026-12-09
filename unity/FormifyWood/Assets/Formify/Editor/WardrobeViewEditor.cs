using System;
using System.Linq;
using UnityEditor;
using UnityEngine;

namespace Formify.Wood.Editor
{
    /// <summary>Offers the imported presets by name for each material slot and rebuilds the wardrobe on any change.</summary>
    [CustomEditor(typeof(WardrobeView))]
    public class WardrobeViewEditor : UnityEditor.Editor
    {
        Material[] presets = Array.Empty<Material>();
        string[] labels = Array.Empty<string>();

        void OnEnable()
        {
            MaterialPreset[] catalog = WoodPresets.LoadCatalog().materials;
            presets = catalog.Select(preset => WoodPresets.Find(preset.id)).ToArray();
            labels = catalog.Select(preset => preset.name).ToArray();
        }

        public override void OnInspectorGUI()
        {
            serializedObject.Update();
            EditorGUI.BeginChangeCheck();

            EditorGUILayout.PropertyField(serializedObject.FindProperty("layoutJson"));
            PresetPopup("Carcass", serializedObject.FindProperty("carcass"));
            PresetPopup("Fronts", serializedObject.FindProperty("fronts"));
            EditorGUILayout.PropertyField(serializedObject.FindProperty("showDoors"));

            bool changed = EditorGUI.EndChangeCheck();
            serializedObject.ApplyModifiedProperties();
            if (changed || GUILayout.Button("Reload layout")) ((WardrobeView)target).Rebuild();
        }

        void PresetPopup(string label, SerializedProperty property)
        {
            int current = Array.IndexOf(presets, property.objectReferenceValue as Material);
            int chosen = EditorGUILayout.Popup(label, current, labels);
            if (chosen != current && chosen >= 0) property.objectReferenceValue = presets[chosen];
        }
    }
}
