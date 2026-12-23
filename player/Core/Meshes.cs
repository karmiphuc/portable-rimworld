using System.Numerics; using System.Reflection; using System.Runtime.InteropServices;
using RimWorld.Planet; using UnityStubs.Rendering; using Verse; using Waylith.Graphics.Meshes; using Waylith.Rendering;
using Camera = UnityEngine.Camera; using Material = Waylith.Rendering.Material; using Mesh = Waylith.Graphics.Meshes.Mesh; using Shader = Waylith.Rendering.Shader; using Texture = Waylith.Rendering.Texture; using RenderTexture = UnityEngine.RenderTexture;
namespace Player;
/// Draws the map, the world and pawn pictures: orders what the game submitted this frame and passes it on with the values its shaders ask for.
public sealed unsafe class Meshes : ICameraTextureRenderer
{
    const int Scene = -10, Water = -11, GrabFrom = -20;
    const byte MapPass = 1, WorldPass = 2, WaterPass = 3, OtherPass = 4;
    static readonly int WaterTexture = UnityEngine.Shader.PropertyToID("_WaterOutputTex"), TimeId = Id("_Time"), ScreenId = Id("_ScreenParams"), ProjectionId = Id("glstate_matrix_projection"), CameraId = Id("_WorldSpaceCameraPos"), ProjectionParamsId = Id("_ProjectionParams"), InverseViewId = Id("unity_MatrixInvV");
    static int Id(string n) => UnityEngine.Shader.PropertyToID(n);
    // The engine's own rules for where a shader value comes from (draw, material, global or default) are called, not copied.
    delegate void Resolver(Material material, DrawPropertyRange range, DrawPropertyArena? arena, out MaterialUniformBytes uniforms, out MaterialTextureResourceSet<Texture?> textures, out bool globals);
    delegate PipelineState StateOf(Material material);
    static readonly Resolver Resolve; static readonly StateOf ResolveState;
    static Meshes()
    {
        var a = typeof(Material).Assembly; const BindingFlags F = BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public;
        Resolve = a.GetType("Waylith.Rendering.MaterialBindingResolver", true)!.GetMethod("ResolveMaterialData", F)!.CreateDelegate<Resolver>();
        ResolveState = a.GetType("Waylith.Rendering.MaterialBindingCache", true)!.GetMethod("ResolvePipelineState", F)!.CreateDelegate<StateOf>();
    }
    public Meshes()
    {
        CameraTextureRenderer.Current = this;
        LayerPassRouter.RegisterLayerMask(UnityEngine.LayerMask.GetMask("World", "WorldText", "WorldSkybox"), WorldPass);
        LayerPassRouter.RegisterLayerMask(UnityEngine.LayerMask.GetMask("WaterDepth"), WaterPass);
        LayerPassRouter.RegisterLayerMask(UnityEngine.LayerMask.GetMask("GravshipMask"), OtherPass);
        LayerPassRouter.SetDefault(MapPass);
        Mesh.ReleaseRequested += m => { if (meshes.Remove(m.Id)) Gpu.Device!.FreeMesh(m.Id); };
    }

    // ---- what is already on the drawing side
    struct Sent { public long Version; public CpuMeshData Data; }
    readonly Dictionary<int, Sent> meshes = [];
    sealed class Prog { public int Id; public Shader Shader = null!; public int[] Wraps = []; }
    readonly Dictionary<(Shader, bool), Prog> programs = [];
    sealed class Bound { public long Version = -1, Globals = -1; public bool UsesGlobals, Valid; public int Frame = -1, At; public MaterialUniformBytes Bytes; public MaterialTextureResourceSet<Texture?> Textures; public int State, Stencil, Queue; public Shader Shader = null!; }
    readonly System.Runtime.CompilerServices.ConditionalWeakTable<Material, Bound> bound = [];
    int frame;
    bool Send(Mesh m)
    {
        var d = m.CpuStorage; if (meshes.TryGetValue(m.Id, out var s) && s.Version == m.Version && s.Data == d) return true;
        if (d.VertexCount == 0 || d.IndexCount == 0) return false; var l = d.Layout; int n = l.StreamCount;
        for (int i = 0; i < n; i++) { var b = d.GetVertexStream(i); Gpu.Device!.MeshStream(m.Id, i, n, (byte*)b.Pointer, b.LengthBytes); }
        var at = l.Attributes; int* a = stackalloc int[at.Length * 7];
        for (int i = 0; i < at.Length; i++) { ref readonly var q = ref at[i]; int* p = a + i * 7; p[0] = (int)q.Semantic; p[1] = (int)q.Format; p[2] = q.Dimension; p[3] = q.Stream; p[4] = q.OffsetBytes; p[5] = l.GetStreamStride(q.Stream); p[6] = 0; }
        var x = d.GetIndexBuffer(); Gpu.Device!.MeshIndices(m.Id, (byte*)x.Pointer, x.LengthBytes, d.IndexFormat == MeshIndexFormat.UInt32, a, at.Length * 7);
        meshes[m.Id] = new Sent { Version = m.Version, Data = d }; return true;
    }
    Prog Program(Shader s, bool instanced)
    {
        if (programs.TryGetValue((s, instanced), out var p)) return p;
        p = new Prog { Id = programs.Count + 1, Shader = s }; programs.Add((s, instanced), p); var slots = s.MaterialLayout.TextureSlots; p.Wraps = new int[slots.Length];
        for (int i = 0; i < slots.Length; i++) p.Wraps[i] = s.Program.textureWrapOverrides is { } w && w.TryGetValue(slots[i].PropertyName, out var v) ? (int)v : -1;
        try { Gpu.Device!.Program(p.Id, ShaderSourceLoader.ReadShaderSource(s.VertexShaderFileName), ShaderSourceLoader.ReadShaderSource(s.FragmentShaderFileName), string.Join(",", slots.Select(q => q.PropertyName)), instanced, s.UseTexture); }
        catch (Exception e) { p.Id = 0; Console.WriteLine($"[shader] {s.Key}: {e.Message}"); }
        return p;
    }
    Bound Bind(Material m)
    {
        var b = bound.GetOrCreateValue(m); if (b.Frame == frame) return b; b.Frame = frame; b.At = -1; long g = GlobalShaderState.Version;
        if (b.Valid && b.Version == m.Version && (!b.UsesGlobals && b.Globals >= 0 || b.Globals == g)) return b;
        b.Version = m.Version; b.Globals = g; b.Valid = true; b.Shader = m.Shader; b.Queue = m.RenderQueue; Resolve(m, default, null, out b.Bytes, out b.Textures, out b.UsesGlobals); Pack(ResolveState(m), out b.State, out b.Stencil); return b;
    }
    static void Pack(PipelineState p, out int state, out int stencil)
    {
        var b = p.Blend; state = (b.Enabled ? 1 : 0) | (int)b.SrcColor << 1 | (int)b.DstColor << 4 | (int)b.SrcAlpha << 7 | (int)b.DstAlpha << 10 | (int)b.ColorOp << 13 | (int)b.AlphaOp << 16 | (p.Depth.Test ? 1 << 19 : 0) | (p.Depth.Write ? 1 << 20 : 0) | (int)p.Cull << 21 | (p.ColorWrite ? 1 << 23 : 0);
        var s = p.Stencil; stencil = s.Enabled ? 1 | (int)s.Compare << 1 | (int)s.PassOp << 4 | (int)s.FailOp << 7 | (int)s.DepthFailOp << 10 | s.Reference << 13 : 0;
    }

    // ---- order
    ulong[] keys = new ulong[1024]; int[] order = new int[1024]; float[] depth = new float[1024]; int count;
    static MeshBounds SortBounds(in MeshDrawCommand c, out bool part)
    {
        part = false; var s = c.Mesh.CpuStorage.SubMeshes; var all = c.Mesh.Bounds;
        if ((uint)c.SubmeshIndex < (uint)s.Length) { var b = s[c.SubmeshIndex].Bounds; if (!b.IsEmpty && (b.MinX != 0 || b.MinY != 0 || b.MinZ != 0 || b.MaxX != 0 || b.MaxY != 0 || b.MaxZ != 0)) { part = all.MinY != b.MinY || all.MaxY != b.MaxY; return b; } }
        return all;
    }
    static int QueueOf(in MeshDrawCommand c, Bound b) { int q = c.RenderQueueOverride > 0 ? c.RenderQueueOverride : b.Queue; return b.Shader.SceneGrab is { } g && q < g.Queue ? g.Queue : q; }
    readonly List<SceneGrabPoint> grabs = [];
    /// Keeps the commands that belong to a pass and sorts them: by queue, see-through ones from far to near, then as submitted.
    void Order(ReadOnlySpan<MeshDrawCommand> all, byte pass, int layers, Matrix4x4* view)
    {
        count = 0; grabs.Clear(); if (keys.Length < all.Length) { int n = all.Length * 2; keys = new ulong[n]; order = new int[n]; depth = new float[n]; }
        float near = float.MaxValue, far = float.MinValue;
        for (int i = 0; i < all.Length; i++)
        {
            ref readonly var c = ref all[i]; if (layers != 0 ? (1 << c.Layer & layers) == 0 || c.PassId is WaterPass or OtherPass : pass != 0 && c.PassId != pass && c.PassId != 0) continue;
            if (c.Mesh.IndexCount == 0) continue; var b = Bind(c.Material); int q = QueueOf(c, b); if (b.Shader.SceneGrab is { } g && !grabs.Contains(g)) grabs.Add(g); float z = float.NaN;
            if (q > 2500 && view != null)
            {
                Vector3 p; if (c.Instancing?.SortCentre is { } mid) p = mid;
                else { var m = SortBounds(c, out bool part); float x = (m.MinX + m.MaxX) * .5f, y = part ? m.MinY : (m.MinY + m.MaxY) * .5f, w = (m.MinZ + m.MaxZ) * .5f; var t = c.Matrix; p = new(t.M11 * x + t.M12 * y + t.M13 * w + t.M14, t.M21 * x + t.M22 * y + t.M23 * w + t.M24, t.M31 * x + t.M32 * y + t.M33 * w + t.M34); }
                z = MathF.Round(MathF.Abs(view->M31 * p.X + view->M32 * p.Y + view->M33 * p.Z + view->M34) * 4096); if (float.IsFinite(z)) { near = Math.Min(near, z); far = Math.Max(far, z); } else z = float.NaN;
            }
            depth[count] = z; order[count] = i; keys[count++] = (q > 2500 ? 1UL << 63 : 0) | (ulong)(q & 0x1fff) << 50 | (uint)i;
        }
        float k = far - near > 65534 ? 65534 / (far - near) : 1; for (int i = 0; i < count; i++) if (!float.IsNaN(depth[i])) keys[i] |= (ulong)(ushort)((far - depth[i]) * k + 1) << 34;
        Array.Sort(keys, order, 0, count); if (grabs.Count > 1) grabs.Sort((x, y) => x.Queue.CompareTo(y.Queue));
    }

    // ---- output
    static void Row(Span<float> to, in Matrix4x4 m) => MemoryMarshal.Cast<Matrix4x4, float>(MemoryMarshal.CreateReadOnlySpan(in m, 1)).CopyTo(to);
    static void View(in CameraView v, Vector3 sun)
    {
        Row(Gpu.Block(16, out int a), v.ViewProjection); var f = Gpu.Block(36, out int b); f[0] = sun.X; f[1] = sun.Y; f[2] = sun.Z; f[3] = 0; Row(f[4..], v.View); Row(f[20..], v.ViewProjection); var s = Gpu.Command(3); s[0] = Gpu.View; s[1] = a; s[2] = b;
    }
    void Emit(ReadOnlySpan<MeshDrawCommand> all, DrawPropertyArena arena)
    {
        int next = 0;
        for (int i = 0; i < count; i++)
        {
            ref readonly var c = ref all[order[i]]; int queue = (int)(keys[i] >> 50) & 0x1fff;
            while (next < grabs.Count && queue >= grabs[next].Queue) { var s = Gpu.Command(2); s[0] = Gpu.Grab; s[1] = Grab(grabs[next++]); }
            Draw(c, arena);
        }
    }
    readonly List<SceneGrabPoint> grabbed = []; int width, height;
    int Grab(SceneGrabPoint g) { int i = grabbed.IndexOf(g); if (i < 0) { i = grabbed.Count; grabbed.Add(g); Gpu.Device!.Target(GrabFrom - i, width, height, 0); } return GrabFrom - i; }
    void Draw(in MeshDrawCommand c, DrawPropertyArena arena)
    {
        var mesh = c.Mesh; if (!Send(mesh)) return; var subs = mesh.CpuStorage.SubMeshes; if ((uint)c.SubmeshIndex >= (uint)subs.Length) return; ref var sub = ref subs[c.SubmeshIndex]; if (sub.IndexCount == 0) return;
        var b = Bind(c.Material); var info = c.Instancing; var p = Program(b.Shader, info != null); if (p.Id == 0) return; var layout = b.Shader.MaterialLayout;
        int block, size = layout.UniformSize; ref var textures = ref b.Textures; MaterialTextureResourceSet<Texture?> own;
        if (c.PropertyRange.Count > 0) { Resolve(c.Material, c.PropertyRange, arena, out var bytes, out own, out _); block = Values(bytes, size); textures = ref own; }
        else { if (b.At < 0) b.At = Values(b.Bytes, size); block = b.At; }
        int many = 0, rows = 0, extra = 0, width = 0;
        if (info != null)
        {
            if (info.Mode != InstanceDrawMode.Direct || info.Ranges != null || info.InstanceCount == 0) return; many = info.InstanceCount;
            foreach (var s in info.StorageBindings) if (s.Dynamic is { } d) { var from = MemoryMarshal.Cast<byte, float>(d.GetBytes(s.Generation)); var to = Gpu.Values(from.Length, out int at); from.CopyTo(to); if (from.Length == many * 16) rows = at; else { extra = at; width = from.Length / many; } }
        }
        Row(Gpu.Values(16, out int matrix), c.Matrix); var slots = layout.TextureSlots; var o = Gpu.Command(16 + slots.Length * 2);
        o[0] = Gpu.DrawMesh; o[1] = o.Length; o[2] = p.Id; o[3] = mesh.Id; o[4] = sub.IndexStart; o[5] = sub.IndexCount; o[6] = sub.BaseVertex; o[7] = b.State; o[8] = b.Stencil; o[9] = matrix; o[10] = block; o[11] = size; o[12] = many; o[13] = rows; o[14] = extra; o[15] = width;
        int all = c.Material.WrapModeOverride is { } w ? (int)w : -1;
        for (int i = 0; i < slots.Length; i++)
        {
            ref var s = ref slots[i]; var t = textures[s.ResourceSlot]; int id;
            if (s.PropertyId == WaterTexture) id = water ? Water : Textures.Gray;
            else if (t != null) id = Textures.Id(t);
            else { id = s.Default == MaterialTextureDefault.Black ? Textures.Black : s.Default == MaterialTextureDefault.Gray ? Textures.Gray : Textures.White; if (b.Shader.SceneGrab is { } g && g.TexturePropertyId == s.PropertyId) id = Grab(g); }
            o[16 + i * 2] = id; o[17 + i * 2] = p.Wraps[i] >= 0 ? p.Wraps[i] : all;
        }
    }
    static int Values(in MaterialUniformBytes b, int size) { if (size == 0) return 0; var from = MemoryMarshal.Cast<MaterialUniformBytes, float>(MemoryMarshal.CreateReadOnlySpan(in b, 1)); int n = Math.Min(128, (size + 3) / 4); from[..n].CopyTo(Gpu.Block(n, out int at)); return at; }

    // ---- frames
    bool water;
    static void Publish(Camera camera, in CameraView v)
    {
        float t = UnityEngine.Time.time, w = camera.pixelWidth, h = camera.pixelHeight; var p = camera.transform.position; GlobalShaderState.SetVector(TimeId, new(t / 20, t, t * 2, t * 3)); GlobalShaderState.SetVector(ScreenId, new(w, h, 1 + 1 / w, 1 + 1 / h));
        GlobalShaderState.SetVector(CameraId, new(p.x, p.y, p.z, 1)); GlobalShaderState.SetVector(ProjectionParamsId, new(-1, camera.nearClipPlane, camera.farClipPlane, 1 / camera.farClipPlane));
        if (Matrix4x4.Invert(v.View, out var back)) { GlobalShaderState.SetMatrix(ProjectionId, v.ViewProjection * back); GlobalShaderState.SetMatrix(InverseViewId, back); }
    }
    static Vector3 Sun(int name, Vector3 other) => UnityEngine.Shader.TryGetGlobalVector(name, out var v) ? new(v.x, v.y, v.z) : other;
    void Fit(int w, int h) { if (w == width && h == height) return; width = w; height = h; Gpu.Device!.Target(Scene, w, h, 0); Gpu.Device.Target(Water, Math.Max(1, w / 2), Math.Max(1, h / 2), 2); for (int i = 0; i < grabbed.Count; i++) Gpu.Device.Target(GrabFrom - i, w, h, 0); }
    /// Draws the map or the world into the scene picture. False when neither is showing.
    public bool Frame(int w, int h)
    {
        frame++; if (Verse.Current.ProgramState == ProgramState.Entry && Find.World == null || LongEventHandler.ShouldWaitForEvent) return false;
        bool map = WorldRendererUtility.DrawingMap && MapGenerator.mapBeingGenerated == null, world = Find.World?.renderer != null && WorldRendererUtility.WorldRendered; if (!map && !world) return false;
        Fit(w, h); var shot = MeshDrawSubmission.CaptureSnapshot(); var all = shot.Commands.AsSpan(0, shot.CommandCount); var arena = shot.PropertyArena;
        if (world) World(all, arena); if (!map) return true; frame++;
        var camera = Verse.Current.CameraDriver?.MyCamera; if (camera == null) return world; var view = CameraViewFactory.GetView(camera); Publish(camera, view); var sun = Sun(ShaderPropertyIDs.MapSunLightDirection, Vector3.UnitY);
        water = false; Order(all, WaterPass, 0, null); // commands without a pass do not occur here
        if (count > 0) { Gpu.To(Water, default(UnityEngine.Color)); View(view, sun); Emit(all, arena); water = true; }
        var eye = view.View; Order(all, MapPass, 0, &eye); // view order decides what covers what
        var sky = Find.CurrentMap?.skyManager; var back = sky != null ? sky.CurSky.colors.sky * new UnityEngine.Color(.13f, .13f, .13f, 1) : default;
        Gpu.To(Scene, world ? null : back, true); View(view, sun); Emit(all, arena); return true;
    }
    readonly List<Camera> cameras = [], live = [];
    void World(Span<MeshDrawCommand> all, DrawPropertyArena arena)
    {
        cameras.Clear(); live.Clear(); Camera.GetActiveCameras(live); var main = Find.Camera; int text = UnityEngine.LayerMask.GetMask("WorldText"); foreach (var c in live) if (c.isActiveAndEnabled && c.targetTexture == null && (main == null || !c.transform.IsChildOf(main.transform))) cameras.Add(c);
        cameras.Sort((a, b) => a.depth.CompareTo(b.depth)); bool first = true; var sun = Sun(ShaderPropertyIDs.PlanetSunLightDirection, default); if (UnityEngine.Shader.TryGetGlobalFloat(ShaderPropertyIDs.PlanetSunLightEnabled, out var on) && on <= .5f) sun = default; if (sun.LengthSquared() > 1e-6f) sun = Vector3.Normalize(sun);
        foreach (var c in cameras)
        {
            frame++; var view = CameraViewFactory.GetView(c); Publish(c, view); int mask = c == Find.WorldCamera ? c.cullingMask | text : c.cullingMask; var eye = view.View; Order(all, 0, mask, &eye);
            bool paint = c.clearFlags is UnityEngine.CameraClearFlags.Color or UnityEngine.CameraClearFlags.Skybox; var color = c.clearFlags is UnityEngine.CameraClearFlags.Color or UnityEngine.CameraClearFlags.Skybox ? c.backgroundColor : new UnityEngine.Color(.0627451f, .09019608f, .11764706f); color.a = 1;
            Gpu.To(Scene, first || paint ? color : null, first || c.clearFlags != UnityEngine.CameraClearFlags.Nothing); View(view, sun); Emit(all, arena); first = false;
        }
    }
    /// Puts the finished scene on the screen, under the interface.
    public static void Show(int w, int h)
    {
        var v = Gpu.Quad(out int index); for (int i = 0; i < 4; i++) { bool r = i is 1 or 2, b = i > 1; v[i] = new Gpu.Vertex { X = r ? w : 0, Y = b ? h : 0, U = r ? 1 : 0, V = b ? 1 : 0, Color = uint.MaxValue }; }
        var s = Gpu.Command(9); s[0] = Gpu.Quads; s[1] = Scene; s[2] = 2; s[3] = index; s[4] = 1; s[5] = s[6] = 0; s[7] = w; s[8] = h;
    }

    // ---- pictures the game takes with its own cameras (portraits, pawn sheets)
    public void Render(RenderTexture target, IReadOnlyList<MeshDrawCommand> commands, CameraView view, UnityEngine.Rect port, UnityEngine.Color? clear)
    {
        if (target == null) return; frame++; var all = commands is List<MeshDrawCommand> l ? CollectionsMarshal.AsSpan(l) : commands.ToArray(); int id = Textures.Target(target), w = target.width, h = target.height;
        int x = (int)MathF.Round(Math.Clamp(port.x, 0, 1) * w), r = (int)MathF.Round(Math.Clamp(port.xMax, 0, 1) * w), y = (int)MathF.Round((1 - Math.Clamp(port.yMax, 0, 1)) * h), b = (int)MathF.Round((1 - Math.Clamp(port.y, 0, 1)) * h); if (r <= x || b <= y) return;
        Order(all, 0, 0, null); grabs.Clear(); Gpu.To(id, clear, true, x, y, r - x, b - y); View(view, default); Emit(all, MeshDrawSubmission.ActiveArena); Gpu.Flush();
    }
    public bool TryReadPixels(RenderTexture source, out byte[] rgba)
    {
        rgba = []; if (source == null) return false; int id = Textures.Target(source); var to = new byte[source.width * source.height * 4]; fixed (byte* p = to) if (!Gpu.Device!.Read(id, 0, 0, source.width, source.height, p)) return false; rgba = to; return true;
    }
    public void ReleaseTarget(RenderTexture target) => Textures.Release(target);
}
