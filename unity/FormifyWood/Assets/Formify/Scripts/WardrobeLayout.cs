using System;
using UnityEngine;

namespace Formify.Wood
{
    /// <summary>
    /// The layout the web app computes for a configuration, as written by `npm run export:unity`.
    /// Millimetres in wardrobe space: x left to right, y up, z back to front.
    /// </summary>
    [Serializable]
    public class WardrobeLayout
    {
        public float[] size;
        public MaterialSlots materials;
        public Board[] boards;
        public Hardware[] hardware;

        public static WardrobeLayout Parse(string json) => JsonUtility.FromJson<WardrobeLayout>(json);
    }

    [Serializable]
    public class MaterialSlots
    {
        public string carcass;
        public string fronts;
    }

    [Serializable]
    public class Board
    {
        public string id;
        public string role;
        public string material;
        public string group;
        public float[] min;
        public float[] max;
        public string grain;

        public bool IsFront => material == "fronts";
    }

    [Serializable]
    public class Hardware
    {
        public string kind;
        public string style;
        public string group;
        public float[] position;
        public string axis;
        public float length;
    }
}
