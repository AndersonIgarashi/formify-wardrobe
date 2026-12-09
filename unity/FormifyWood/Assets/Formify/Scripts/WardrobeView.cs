using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.Rendering;

namespace Formify.Wood
{
    /// <summary>
    /// Builds the wardrobe from a layout exported by the web app, the way WardrobeViewer.ts does:
    /// one mesh per material slot for the fixed boards, and one object per moving group (a door
    /// leaf or a drawer) so it can be shown, hidden or animated on its own.
    /// The generated objects are not saved with the scene; they are rebuilt whenever it loads.
    /// </summary>
    [ExecuteAlways]
    public class WardrobeView : MonoBehaviour
    {
        [SerializeField] TextAsset layoutJson;
        [SerializeField] Material carcass;
        [SerializeField] Material fronts;
        [SerializeField] Material darkMetal;
        [SerializeField] Material chrome;
        [SerializeField] bool showDoors = true;

        static readonly Dictionary<PrimitiveType, Mesh> primitives = new();

        readonly List<Mesh> meshes = new();
        readonly List<GameObject> doors = new();
        Transform content;

        public Material Carcass => carcass;
        public Material Fronts => fronts;
        public Bounds Bounds { get; private set; }

        public bool ShowDoors
        {
            get => showDoors;
            set
            {
                showDoors = value;
                foreach (GameObject door in doors) door.SetActive(value);
            }
        }

        public void Configure(TextAsset layout, Material carcassMaterial, Material frontsMaterial, Material dark, Material bright)
        {
            layoutJson = layout;
            carcass = carcassMaterial;
            fronts = frontsMaterial;
            darkMetal = dark;
            chrome = bright;
            Rebuild();
        }

        public void SetMaterials(Material carcassMaterial, Material frontsMaterial)
        {
            carcass = carcassMaterial;
            fronts = frontsMaterial;
            Rebuild();
        }

        void OnEnable() => Rebuild();

        void OnDisable() => Clear();

        [ContextMenu("Rebuild")]
        public void Rebuild()
        {
            Clear();
            if (layoutJson == null) return;

            WardrobeLayout layout = WardrobeLayout.Parse(layoutJson.text);
            Vector3 size = new Vector3(layout.size[0], layout.size[1], layout.size[2]) * BoardMesh.Millimetre;
            Bounds = new Bounds(transform.position + Vector3.up * size.y / 2, size);

            content = NewObject("Generated", transform).transform;
            content.localPosition = new Vector3(-size.x / 2, 0, size.z / 2);

            Board[] fixedBoards = layout.boards.Where(board => string.IsNullOrEmpty(board.group)).ToArray();
            AddBoards(content, fixedBoards);
            foreach (Hardware item in layout.hardware.Where(item => string.IsNullOrEmpty(item.group)))
            {
                AddHardware(content, item);
            }

            foreach (IGrouping<string, Board> group in layout.boards.Except(fixedBoards).GroupBy(board => board.group))
            {
                Transform moving = NewObject(group.Key, content).transform;
                AddBoards(moving, group.ToArray());
                foreach (Hardware item in layout.hardware.Where(item => item.group == group.Key))
                {
                    AddHardware(moving, item);
                }
                if (group.Any(board => board.role == "door"))
                {
                    doors.Add(moving.gameObject);
                    moving.gameObject.SetActive(showDoors);
                }
            }
        }

        void AddBoards(Transform parent, Board[] boards)
        {
            AddSlot(parent, boards.Where(board => !board.IsFront).ToArray(), carcass, "Carcass");
            AddSlot(parent, boards.Where(board => board.IsFront).ToArray(), fronts, "Fronts");
        }

        void AddSlot(Transform parent, Board[] boards, Material material, string label)
        {
            if (boards.Length == 0) return;
            Mesh mesh = BoardMesh.Build(boards, $"{parent.name} {label}");
            mesh.hideFlags = HideFlags.DontSave;
            meshes.Add(mesh);
            AddRenderer(NewObject(label, parent), mesh, material);
        }

        void AddHardware(Transform parent, Hardware item)
        {
            float length = item.length * BoardMesh.Millimetre;
            Vector3 position = BoardMesh.ToUnity(item.position[0], item.position[1], item.position[2]);
            PrimitiveType shape;
            Material material = darkMetal;
            Vector3 scale;
            Quaternion rotation = Quaternion.identity;

            // Unity's sphere and cylinder are 1 unit across and the cylinder is 2 tall,
            // where the web's unit meshes have radius 1 and height 1.
            switch (item.kind)
            {
                case "handle" when item.style == "knob":
                    shape = PrimitiveType.Sphere;
                    scale = Vector3.one * 0.028f;
                    position += Vector3.back * 0.016f;
                    break;
                case "handle":
                    shape = PrimitiveType.Cube;
                    scale = item.axis == "y" ? new Vector3(0.012f, length, 0.028f) : new Vector3(length, 0.012f, 0.028f);
                    position += Vector3.back * 0.014f;
                    break;
                case "rail":
                    shape = PrimitiveType.Cylinder;
                    material = chrome;
                    scale = new Vector3(0.025f, length / 2, 0.025f);
                    rotation = Quaternion.Euler(0, 0, 90);
                    break;
                case "leg":
                    shape = PrimitiveType.Cylinder;
                    scale = new Vector3(0.04f, length / 2, 0.04f);
                    break;
                default:
                    return;
            }

            GameObject instance = NewObject(item.kind, parent);
            instance.transform.localPosition = position;
            instance.transform.localRotation = rotation;
            instance.transform.localScale = scale;
            AddRenderer(instance, PrimitiveMesh(shape), material);
        }

        static Mesh PrimitiveMesh(PrimitiveType shape)
        {
            if (primitives.TryGetValue(shape, out Mesh mesh) && mesh != null) return mesh;

            GameObject source = GameObject.CreatePrimitive(shape);
            mesh = source.GetComponent<MeshFilter>().sharedMesh;
            DestroyNow(source);
            return primitives[shape] = mesh;
        }

        static void AddRenderer(GameObject target, Mesh mesh, Material material)
        {
            target.AddComponent<MeshFilter>().sharedMesh = mesh;
            MeshRenderer renderer = target.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            renderer.shadowCastingMode = ShadowCastingMode.On;
        }

        static GameObject NewObject(string name, Transform parent)
        {
            var instance = new GameObject(name) { hideFlags = HideFlags.DontSave };
            instance.transform.SetParent(parent, false);
            return instance;
        }

        void Clear()
        {
            if (content != null) DestroyNow(content.gameObject);
            content = null;
            foreach (Mesh mesh in meshes) DestroyNow(mesh);
            meshes.Clear();
            doors.Clear();
        }

        static void DestroyNow(Object target)
        {
            if (Application.isPlaying) Destroy(target);
            else DestroyImmediate(target);
        }
    }
}
