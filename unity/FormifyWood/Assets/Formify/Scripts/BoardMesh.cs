using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Formify.Wood
{
    /// <summary>
    /// Port of web/lib/three/boardGeometry.ts. Merges boards into one mesh in metres.
    /// UV0.xy is in metres with U along the grain: on the faces that contain the grain axis U
    /// follows it, and on the two end faces U follows the longer edge, the way edge banding is
    /// applied. UV0.z is the board seed. Tangents follow U, so the shader's relief uses the same
    /// frame the web version derives per pixel.
    /// </summary>
    public static class BoardMesh
    {
        public const float Millimetre = 0.001f;

        static readonly int[][] FrontCorners = { new[] { 0, 0 }, new[] { 1, 0 }, new[] { 1, 1 }, new[] { 0, 1 } };
        static readonly int[][] BackCorners = { new[] { 0, 0 }, new[] { 0, 1 }, new[] { 1, 1 }, new[] { 1, 0 } };

        /// <summary>Wardrobe space is right-handed with z towards the viewer; Unity looks down +z.</summary>
        public static Vector3 ToUnity(float x, float y, float z) => new Vector3(x, y, -z) * Millimetre;

        // FNV-1a over the id, reduced to 12 bits so the shader can recover the integer after interpolation.
        public static float SeedOf(string id)
        {
            uint hash = 2166136261;
            foreach (char character in id)
            {
                hash ^= character;
                hash *= 16777619;
            }
            return (hash >> 20) / 4096f;
        }

        public static Mesh Build(IReadOnlyList<Board> boards, string name)
        {
            int vertexCount = boards.Count * 24;
            var positions = new List<Vector3>(vertexCount);
            var normals = new List<Vector3>(vertexCount);
            var tangents = new List<Vector4>(vertexCount);
            var uvs = new List<Vector3>(vertexCount);
            var indices = new List<int>(boards.Count * 36);
            var point = new float[3];

            foreach (Board board in boards)
            {
                int grain = AxisIndex(board.grain);
                float seed = SeedOf(board.id);

                for (int a = 0; a < 3; a++)
                {
                    int b = (a + 1) % 3;
                    int c = (a + 2) % 3;
                    int longer = board.max[b] - board.min[b] >= board.max[c] - board.min[c] ? b : c;
                    int uAxis = grain == b || grain == c ? grain : longer;
                    int vAxis = uAxis == b ? c : b;

                    for (int sign = 1; sign >= -1; sign -= 2)
                    {
                        Vector3 normal = Direction(a) * sign;
                        Vector3 tangent = Direction(uAxis);
                        float handedness = Vector3.Dot(Vector3.Cross(normal, tangent), Direction(vAxis)) > 0 ? 1 : -1;
                        int first = positions.Count;

                        foreach (int[] corner in sign > 0 ? FrontCorners : BackCorners)
                        {
                            point[a] = sign > 0 ? board.max[a] : board.min[a];
                            point[b] = corner[0] == 1 ? board.max[b] : board.min[b];
                            point[c] = corner[1] == 1 ? board.max[c] : board.min[c];

                            positions.Add(ToUnity(point[0], point[1], point[2]));
                            normals.Add(normal);
                            tangents.Add(new Vector4(tangent.x, tangent.y, tangent.z, handedness));
                            uvs.Add(new Vector3(
                                (point[uAxis] - board.min[uAxis]) * Millimetre,
                                (point[vAxis] - board.min[vAxis]) * Millimetre,
                                seed));
                        }

                        // Mirroring z reverses the winding, so the web's triangles are listed backwards here.
                        indices.AddRange(new[] { first, first + 2, first + 1, first, first + 3, first + 2 });
                    }
                }
            }

            var mesh = new Mesh { name = name };
            if (vertexCount > 65535) mesh.indexFormat = IndexFormat.UInt32;
            mesh.SetVertices(positions);
            mesh.SetNormals(normals);
            mesh.SetTangents(tangents);
            mesh.SetUVs(0, uvs);
            mesh.SetTriangles(indices, 0);
            mesh.RecalculateBounds();
            return mesh;
        }

        static int AxisIndex(string axis) => axis == "x" ? 0 : axis == "y" ? 1 : 2;

        static Vector3 Direction(int axis) => axis == 0 ? Vector3.right : axis == 1 ? Vector3.up : Vector3.back;
    }
}
