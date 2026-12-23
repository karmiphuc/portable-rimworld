using System.Runtime.InteropServices.JavaScript;
namespace Player;
/// Passes the collected drawing to draw.js. Addresses point into the shared memory of the runtime.
sealed unsafe partial class WebGpu : IGpu
{
    const string M = "draw";
    [JSImport("tex", M)] internal static partial void Tex(int id, int level, int format, int w, int h, nint p, int n, int flags);
    [JSImport("target", M)] internal static partial void Tar(int id, int w, int h, int kind);
    [JSImport("free", M)] internal static partial void Fre(int id);
    [JSImport("meshStream", M)] internal static partial void MesS(int id, int s, int count, nint p, int n);
    [JSImport("meshIndices", M)] internal static partial void MesI(int id, nint p, int n, bool wide, nint a, int an);
    [JSImport("shader", M)] internal static partial void Sha(int id, string v, string f, string samplers, bool instanced, bool textured);
    [JSImport("freeMesh", M)] internal static partial void FreM(int id);
    [JSImport("run", M)] internal static partial void Go(nint c, int cn, nint q, int qn, nint v, int vn);
    [JSImport("read", M)] internal static partial bool Rea(int t, int x, int y, int w, int h, nint p);
    [JSImport("glyph", M)] internal static partial void Gly(int font, int style, double px, int code, nint p);
    [JSImport("compressed", M)] internal static partial bool Comp();
    public bool Compressed { get; } = Comp();
    public void Texture(int id, int level, int format, int w, int h, byte* p, int n, int flags) => Tex(id, level, format, w, h, (nint)p, n, flags);
    public void Target(int id, int w, int h, int kind) => Tar(id, w, h, kind);
    public void Free(int id) => Fre(id);
    public void MeshStream(int id, int s, int count, byte* p, int n) => MesS(id, s, count, (nint)p, n);
    public void MeshIndices(int id, byte* p, int n, bool wide, int* a, int an) => MesI(id, (nint)p, n, wide, (nint)a, an);
    public void Program(int id, string v, string f, string samplers, bool instanced, bool textured) => Sha(id, v, f, samplers, instanced, textured);
    public void FreeMesh(int id) => FreM(id);
    public void Run(int* c, int cn, byte* q, int qn, float* v, int vn) => Go((nint)c, cn, (nint)q, qn, (nint)v, vn);
    public bool Read(int t, int x, int y, int w, int h, byte* p) => Rea(t, x, y, w, h, (nint)p);
    public void Glyph(int font, int style, float px, int code, float* p) => Gly(font, style, px, code, (nint)p);
}
