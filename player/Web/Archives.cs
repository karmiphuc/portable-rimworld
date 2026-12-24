using System.Reflection.Metadata; using System.Reflection.Metadata.Ecma335; using System.Reflection.PortableExecutable; using System.Runtime.InteropServices; using System.Runtime.InteropServices.JavaScript;
namespace Player;
/// Keeps the game's asset archives in the device's storage. The engine maps them into memory whole, which in a browser means a copy of more than 100 MB.
/// Here they get an address outside the memory. The engine's one method that turns a place in an archive into an address then asks for just the piece it needs.
/// That method is changed as the engine's file is read, in memory only. If it ever looks different, nothing is changed and the archives are copied as before.
static unsafe partial class Archives
{
    [JSImport("edit", "files")] static partial void Edit(string path, int at, byte[] bytes);
    [JSImport("piece", "files")] static partial void Piece([JSMarshalAs<JSType.Number>] double from, int count, int to);
    static readonly byte* slots = (byte*)NativeMemory.AlignedAlloc(64 * 64, 16); static int slot; static byte* big; static nint room;
    // ldfld disposed, ThrowIf, three bounds checks and their exception, ldfld bytes + offset, new ReadOnlySpan, ret; -1 is any byte
    static readonly int[] was = [0x02, 0x7B, -1, -1, -1, 4, 0x02, 0x28, -1, -1, -1, 0x0A, 0x03, 0x16, 0x6A, 0x32, 0x10, 0x04, 0x16, 0x32, 0x0C, 0x03, 0x02, 0x7B, -1, -1, -1, 4, 0x04, 0x6A, 0x59, 0x31, 0x0B, 0x72, -1, -1, -1, 0x70, 0x73, -1, -1, -1, 0x0A, 0x7A, 0x02, 0x7B, -1, -1, -1, 4, 0x03, 0xD3, 0x58, 0x04, 0x73, -1, -1, -1, 0x0A, 0x2A];
    public static void Install(string engine)
    {
        var f = typeof(Thread).GetField("PlayerMap"); if (f == null) return; var b = File.ReadAllBytes(engine); int at = -1, min = 0;
        for (int i = 0; i <= b.Length - was.Length; i++) { int k = 0; while (k < was.Length && (was[k] < 0 || was[k] == b[i + k])) k++; if (k == was.Length) { if (at >= 0) { at = -1; break; } at = i; } }
        using (var pe = new PEReader(new MemoryStream(b))) { var r = pe.GetMetadataReader(); foreach (var h in r.MemberReferences) { var m = r.GetMemberReference(h); if (!r.StringComparer.Equals(m.Name, "Min") || m.Parent.Kind != HandleKind.TypeReference || !r.StringComparer.Equals(r.GetTypeReference((TypeReferenceHandle)m.Parent).Name, "Math")) continue; if (r.GetBlobBytes(m.Signature) is [0, 2, 0x18, 0x18, 0x18]) min = MetadataTokens.GetToken(h); } }
        if (at < 0 || min == 0) { Console.WriteLine("The engine reads its archives in a new way; they are copied into memory."); return; }
        var now = new byte[was.Length]; var old = b.AsSpan(at, was.Length); int n = 0; void Put(params ReadOnlySpan<byte> x) { x.CopyTo(now.AsSpan(n)); n += x.Length; }
        Put(old[..12]); Put(old[44..53]); Put(0x04, 0xD3, 0x28, (byte)min, (byte)(min >> 8), (byte)(min >> 16), (byte)(min >> 24)); Put(old[53..]); // the rest stays 0, which does nothing
        f.SetValue(null, (Func<nint, nint, nint>)Fetch); Edit(engine, at, now);
    }
    static nint Fetch(nint from, nint count)
    {
        if (count < 0) throw new InvalidDataException("Pack entry lies outside the file"); byte* to;
        if (count <= 64) to = slots + slot++ % 64 * 64;
        else { if (count > room || room > 4 << 20 && count < 1 << 20) { NativeMemory.Free(big); room = Math.Max(count, (nint)(1 << 20)); big = (byte*)NativeMemory.Alloc((nuint)room); } to = big; }
        Piece((uint)from, (int)count, (int)to); return (nint)to;
    }
}
