using System.Runtime.CompilerServices; using System.Runtime.InteropServices;
using Waylith.Rendering;
using Waylith.Graphics.Textures;
namespace Player;
/// What the drawing side must provide. The browser build implements it with WebGL.
public unsafe interface IGpu
{
    bool Compressed { get; }
    void Texture(int id, int level, int format, int width, int height, byte* data, int length, int flags);
    /// Kinds: 0 eight bits a channel, 1 half floats, 2 one half float.
    void Target(int id, int width, int height, int kind);
    void Free(int id);
    void MeshStream(int id, int stream, int streams, byte* data, int length);
    /// Attributes are groups of seven: meaning, format, size, stream, offset, stride, unused.
    void MeshIndices(int id, byte* data, int length, bool wide, int* attributes, int count);
    void Program(int id, string vertex, string fragment, string samplers, bool instanced, bool textured);
    void FreeMesh(int id);
    void Run(int* commands, int commandCount, byte* quads, int quadBytes, float* values, int valueCount);
    bool Read(int target, int x, int y, int width, int height, byte* rgba);
    void Glyph(int font, int style, float pixels, int codePoint, float* result);
}
/// Collects a frame's drawing and hands it over in one call.
public static unsafe class Gpu
{
    public static IGpu? Device;
    public const int Quads = 1, SetTarget = 2, DrawMesh = 3, View = 4, Grab = 5;
    public static int Position => cmdN;
    static int[] cmd = GC.AllocateUninitializedArray<int>(1 << 14, true); static int cmdN;
    static float[] val = GC.AllocateUninitializedArray<float>(1 << 14, true); static int valN;
    static Vertex[] quads = GC.AllocateUninitializedArray<Vertex>(1 << 14, true); static int vertN;
    public static int DrawCalls, QuadCount;
    [StructLayout(LayoutKind.Sequential)] public struct Vertex { public float X, Y, U, V; public uint Color; }
    static T[] Grow<T>(T[] a, int need) { if (need <= a.Length) return a; var b = GC.AllocateUninitializedArray<T>(Math.Max(need, a.Length * 2), true); Array.Copy(a, b, a.Length); return b; }
    public static Span<int> Command(int n) { cmd = Grow(cmd, cmdN + n); var s = cmd.AsSpan(cmdN, n); cmdN += n; DrawCalls++; return s; }
    public static Span<float> Values(int n, out int at) { val = Grow(val, valN + n); at = valN; valN += n; return val.AsSpan(at, n); }
    public static Span<Vertex> Quad(out int index) { quads = Grow(quads, vertN + 4); index = vertN / 4; var s = quads.AsSpan(vertN, 4); vertN += 4; return s; }
    /// Lengthens the last quad run when nothing else was drawn since.
    public static bool Extend(int open, int index)
    {
        if (open != cmdN - 9 || cmd[open] != Quads || cmd[open + 3] + cmd[open + 4] != index) return false; cmd[open + 4]++; return true;
    }
    /// A quad kind that paints two colours through a mask picture. Numbers from 16 up index the pairs sent along in the values.
    public static int Masked(int mask, uint second) { Values(2, out int at)[0] = mask; val[at + 1] = BitConverter.UInt32BitsToSingle(second); return 16 + at; }
    /// Reserves values at a place the drawing side can bind as a block.
    public static Span<float> Block(int n, out int at) { valN = (valN + 63) & ~63; return Values(n, out at); }
    public static void To(int target, UnityEngine.Color? clear, bool depth = false, int x = 0, int y = 0, int w = 0, int h = 0)
    {
        var v = Values(4, out int at); var q = clear ?? default; v[0] = q.r; v[1] = q.g; v[2] = q.b; v[3] = q.a; var s = Command(8); s[0] = SetTarget; s[1] = target; s[2] = (clear is null ? 0 : 1) | (depth ? 2 : 0); s[3] = at; s[4] = x; s[5] = y; s[6] = w; s[7] = h;
    }
    public static void Flush()
    {
        if (Device != null && cmdN > 0) fixed (int* c = cmd) fixed (Vertex* q = quads) fixed (float* v = val) Device.Run(c, cmdN, (byte*)q, vertN * sizeof(Vertex), v, valN);
        QuadCount = vertN / 4; cmdN = vertN = valN = 0; DrawCalls = 0;
    }
}
/// Gives every texture that is actually drawn an id on the drawing side, and loads its pixels at that moment.
public static unsafe class Textures
{
    sealed class Entry { public int Id; public bool Ready, IsTarget; public int Check = -1; public long Sum; public int W, H; ~Entry() { lock (gone) gone.Enqueue(Id); } }
    static readonly Queue<int> gone = new();
    static readonly ConditionalWeakTable<object, Entry> known = new();
    static int next = 1; public static int Frame; public static int Loaded; public static long Pixels;
    public static int Largest = 2048; public const int White = 0, Glyphs = -1, Black = -2, Gray = -3;
    public static void Release(UnityEngine.RenderTexture rt) { if (rt.CoreTexture is { } c && known.TryGetValue(c, out var e) && e.IsTarget && e.W > 0) { Gpu.Device?.Free(e.Id); e.W = e.H = 0; } }
    /// The engine reports a discarded render picture only if a PC graphics card made it, so the ones the game destroyed are looked for here. A colonist sheet is 16 MB and each load makes a new one.
    static readonly List<(WeakReference<UnityEngine.RenderTexture> Of, Entry Entry)> targets = [];
    public static void Collect()
    {
        Frame++; lock (gone) while (gone.TryDequeue(out var id)) { Gpu.Device?.Free(id); }
        if (Frame % 60 == 0) targets.RemoveAll(t => { if (t.Of.TryGetTarget(out var rt) && rt != null && t.Entry.W > 0) return false; if (t.Entry.W > 0) { Gpu.Device?.Free(t.Entry.Id); t.Entry.W = t.Entry.H = 0; } return true; });
    }
    static Entry For(object o) => known.GetValue(o, static _ => new Entry { Id = next++ });
    public static int Id(UnityEngine.Texture? t)
    {
        if (t is UnityEngine.RenderTexture rt) return Target(rt);
        return t is null ? White : Id(t.CoreTexture);
    }
    public static int Target(UnityEngine.RenderTexture rt)
    {
        var e = For(rt.CoreTexture); if (e.W != rt.width || e.H != rt.height) { if (e.W == 0) targets.Add((new(rt), e)); e.IsTarget = true; e.W = rt.width; e.H = rt.height; Gpu.Device!.Target(e.Id, e.W, e.H, rt.format is UnityEngine.RenderTextureFormat.ARGBHalf or UnityEngine.RenderTextureFormat.ARGBFloat ? 1 : 0); } return e.Id;
    }
    public static int Id(Texture? t)
    {
        if (t is null) return White;
        var e = For(t); if (e.IsTarget || t is not Texture2D d) return e.Id;
        if (!e.Ready) { Load(d, e); return e.Id; }
        if (d.SourcePath == null && Frame - e.Check > 10) { e.Check = Frame; var s = Sum(d); if (s != e.Sum) Load(d, e); } // pictures the game paints itself
        return e.Id;
    }
    static long Sum(Texture2D d)
    {
        var c = d.CpuData; if (c is null || !c.HasData) return 0; var b = c.Levels[0]; long h = b.Length * 31L + d.width; int step = Math.Max(1, b.Length / 8 / 512);
        fixed (byte* p = b) { var q = (long*)p; for (int i = 0; i < b.Length / 8; i += step) h = h * 1099511628211 ^ q[i]; } return h;
    }
    delegate void Turn(byte[] level, LoadedTextureFormat format, int w, int h);
    static readonly Turn turn = typeof(UnityEngine.Texture2D).Assembly.GetTypes().Select(t => t.GetMethod("FlipNative", System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.NonPublic)).First(m => m != null)!.CreateDelegate<Turn>();
    /// A mod's own picture. The game drops its copy after reading it, so it is read again here. These files start at the bottom row; the engine's own method turns them.
    static void Loose(Texture2D d, Entry e, string path)
    {
        var b = Verse.ModDdsLoader.ReadDds(path, out int w, out int h, out var kind, out int mips); Loaded++; Pixels += (long)w * h; int flags = (int)d.filterMode | ((int)d.wrapMode << 4) | 256;
        var f = kind switch { UnityEngine.TextureFormat.RGBA32 => LoadedTextureFormat.Rgba32, UnityEngine.TextureFormat.BC7 => LoadedTextureFormat.Bc7, UnityEngine.TextureFormat.DXT1 => LoadedTextureFormat.Dxt1, UnityEngine.TextureFormat.DXT5 => LoadedTextureFormat.Dxt5, _ => throw new NotSupportedException(kind.ToString()) };
        int block = f == LoadedTextureFormat.Dxt1 ? 8 : 16, at = 0, count = f != LoadedTextureFormat.Rgba32 && Gpu.Device!.Compressed && w % 4 == 0 && h % 4 == 0 ? mips : 1; if (count > 1) flags |= count << 16;
        for (int i = 0; i < count; i++)
        {
            int x = Math.Max(1, w >> i), y = Math.Max(1, h >> i), n = f == LoadedTextureFormat.Rgba32 ? x * y * 4 : (x + 3) / 4 * ((y + 3) / 4) * block; if (at + n > b.Length) throw new InvalidDataException("picture cut short");
            var level = b.AsSpan(at, n).ToArray(); turn(level, f, x, y); fixed (byte* p = level) Gpu.Device!.Texture(e.Id, i, (int)f, x, y, p, n, flags); at += n;
        }
    }
    static void Load(Texture2D d, Entry e)
    {
        e.Ready = true; e.Check = Frame; bool had = d.CpuData?.HasData ?? false; TexturePixelData? c = null;
        try { c = d.EnsureCpuData(); } catch (Exception x) { Console.WriteLine($"[texture] {d.Name}: {x.Message}"); }
        if ((c is null || !c.HasData) && d.SourcePath is { } dds && dds.EndsWith(".dds", StringComparison.OrdinalIgnoreCase)) try { Loose(d, e, dds); return; } catch (Exception x) { Console.WriteLine($"[texture] {dds}: {x.Message}"); }
        if (c is null || !c.HasData) { byte* none = stackalloc byte[4]; Gpu.Device!.Texture(e.Id, 0, 4, 1, 1, none, 4, 0); return; }
        var sw = c.Swizzle; int flags = (int)d.filterMode | ((int)d.wrapMode << 4) | (d.MipCount > 1 ? 256 : 0) | (sw.IsIdentity ? 0 : 512);
        int top = 0; while (top + 1 < c.Levels.Length && Math.Max(c.Width >> top, c.Height >> top) > Largest) top++;
        int count = Gpu.Device!.Compressed && c.Format is LoadedTextureFormat.Bc7 or LoadedTextureFormat.Dxt1 or LoadedTextureFormat.Dxt5 && (c.Width >> top) % 4 == 0 && (c.Height >> top) % 4 == 0 ? c.Levels.Length - top : 1; // graphics chips refuse packed pictures whose sides are not whole blocks
        if (count > 1) flags |= count << 16;
        for (int i = 0; i < count; i++) fixed (byte* p = c.Levels[i + top]) Gpu.Device.Texture(e.Id, i, (int)c.Format, Math.Max(1, c.Width >> i + top), Math.Max(1, c.Height >> i + top), p, c.Levels[i + top].Length, flags);
        e.Sum = Sum(d); Loaded++; Pixels += (long)c.Width * c.Height;
        if (!had && d.SourcePath != null) c.Release();
    }
}
