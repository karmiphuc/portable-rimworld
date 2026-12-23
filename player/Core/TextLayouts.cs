using UnityEngine;
namespace Player;
/// Turns text into positioned characters: wrapping, bold/italic/colour/size tags, cursor positions.
public sealed class TextLayout
{
    public struct Char { public int Code; public float X, Size; public byte Style; public bool Tinted; public Color32 Tint; public int Line; }
    public struct Line { public int First, Count; public float Top, Width, Ascent, Pitch, FirstLine; }
    public Char[] Chars = []; public Line[] Lines = []; public float Width, Height;
    float[] at = [0]; int[] lineAt = [0]; // for every position in the source text
    public int LineOf(int i) => lineAt[Math.Clamp(i, 0, lineAt.Length - 1)];
    public Vector2 PositionOf(int i) { i = Math.Clamp(i, 0, at.Length - 1); return new(at[i], Lines[lineAt[i]].Top); }
    public int IndexAt(Vector2 p)
    {
        int l = 0; while (l + 1 < Lines.Length && p.y >= Lines[l + 1].Top) l++;
        int best = 0; float d = float.MaxValue; for (int i = 0; i < at.Length; i++) if (lineAt[i] == l && Math.Abs(at[i] - p.x) < d) { d = Math.Abs(at[i] - p.x); best = i; }
        return best;
    }
    struct Unit { public int Code, Source, Length; public float Size, Advance; public byte Style; public bool Tinted; public Color32 Tint; }
    public static TextLayout Build(Fonts fonts, int font, float size, FontStyle style, string text, float wrap, bool rich, float scale)
    {
        if (size <= 0) size = fonts.Size(font);
        var units = new List<Unit>(text.Length); var bold = 0; var italic = 0; var sizes = new Stack<float>(); var tints = new Stack<Color32>(); byte basic = (byte)style;
        for (int i = 0; i < text.Length;)
        {
            if (rich && text[i] == '<' && Tag(text, i, out int end, ref bold, ref italic, sizes, tints)) { i = end; continue; }
            int n = char.IsHighSurrogate(text[i]) && i + 1 < text.Length && char.IsLowSurrogate(text[i + 1]) ? 2 : 1, code = n == 2 ? char.ConvertToUtf32(text[i], text[i + 1]) : text[i];
            var u = new Unit { Code = code, Source = i, Length = n, Size = sizes.Count > 0 ? sizes.Peek() : size, Style = (byte)(basic | (bold > 0 ? 1 : 0) | (italic > 0 ? 2 : 0)) };
            if (tints.Count > 0) { u.Tinted = true; u.Tint = tints.Peek(); }
            u.Advance = code == '\n' || code == '\r' || code == 0x200B ? 0 : code == '\t' ? 4 * fonts.Advance(font, u.Style, ' ', u.Size, scale) : fonts.Advance(font, u.Style, code, u.Size, scale);
            units.Add(u); i += n;
        }
        var r = new TextLayout { at = new float[text.Length + 1], lineAt = new int[text.Length + 1] }; var chars = new List<Char>(units.Count); var lines = new List<Line>(); float top = 0; int a = 0;
        bool endsOpen = false; wrap = wrap > 0 ? wrap + 0.01f : wrap;
        do
        {
            int b = a, lastSpace = -1; float w = 0, seen = 0; bool broke = false;
            for (; b < units.Count; b++)
            {
                var u = units[b]; if (u.Code == '\n') { broke = true; break; }
                if (u.Code is ' ' or '\t' or 0x200B) { lastSpace = b; w += u.Advance; continue; }
                if (wrap >= 0 && w + u.Advance > wrap && b > a) { b = lastSpace >= a ? lastSpace + 1 : b; break; }
                w += u.Advance; if (u.Code > 0x2E80) lastSpace = b; // these scripts may break after any character
            }
            float big = a < b ? 0 : size; for (int i = a; i < b; i++) big = Math.Max(big, units[i].Size);
            var m = fonts.Metrics(font, big); float x = 0; var line = new Line { First = chars.Count, Top = top, Ascent = m.Ascent, Pitch = m.Pitch, FirstLine = m.First };
            for (int i = a; i < b; i++)
            {
                var u = units[i]; for (int k = 0; k < u.Length; k++) { r.at[u.Source + k] = x; r.lineAt[u.Source + k] = lines.Count; }
                if (u.Code is not (' ' or '\t' or '\r' or 0x200B or 0xA0)) { chars.Add(new Char { Code = u.Code, X = x, Size = u.Size, Style = u.Style, Tinted = u.Tinted, Tint = u.Tint, Line = lines.Count }); seen = x + u.Advance; }
                x += u.Advance;
            }
            line.Count = chars.Count - line.First; line.Width = broke || b >= units.Count ? x : seen; // spaces at a wrap do not count
            if (broke) { r.at[units[b].Source] = x; r.lineAt[units[b].Source] = lines.Count; }
            r.Width = Math.Max(r.Width, line.Width); r.Height = top + m.First; top += m.Pitch; lines.Add(line); endsOpen = broke; a = broke ? b + 1 : b;
            if (a >= units.Count) { r.at[text.Length] = x; r.lineAt[text.Length] = lines.Count - 1; }
        } while (a < units.Count || endsOpen && Again(ref endsOpen));
        r.Chars = chars.ToArray(); r.Lines = lines.ToArray();
        for (int i = 1, from = 0; i <= text.Length; i++) { if (i == text.Length) break; if (r.lineAt[i] < r.lineAt[from]) { r.lineAt[i] = r.lineAt[from]; r.at[i] = r.at[from]; } else from = i; } // positions inside tags
        return r;
    }
    static bool Again(ref bool open) { open = false; return true; }
    static bool Tag(string s, int i, out int end, ref int bold, ref int italic, Stack<float> sizes, Stack<Color32> tints)
    {
        end = s.IndexOf('>', i); if (end < 0 || end - i > 40) return false; var t = s.AsSpan(i + 1, end - i - 1); end++;
        bool Is(ReadOnlySpan<char> a, string b) => a.Equals(b, StringComparison.OrdinalIgnoreCase);
        if (Is(t, "b")) { bold++; return true; } if (Is(t, "/b")) { bold = Math.Max(0, bold - 1); return true; }
        if (Is(t, "i")) { italic++; return true; } if (Is(t, "/i")) { italic = Math.Max(0, italic - 1); return true; }
        if (Is(t, "/color")) { tints.TryPop(out _); return true; } if (Is(t, "/size")) { sizes.TryPop(out _); return true; }
        if (t.StartsWith("size=", StringComparison.OrdinalIgnoreCase) && float.TryParse(t[5..].Trim('"'), out var z)) { sizes.Push(z); return true; }
        if (t.StartsWith("color=", StringComparison.OrdinalIgnoreCase)) { tints.Push(ColorUtility.TryParseHtmlString(t[6..].Trim('"').ToString(), out var c) ? c : new Color32(255, 255, 255, 255)); return true; }
        return false;
    }
}
/// Sizes and glyph pictures of the imported fonts.
public sealed unsafe class Fonts
{
    public readonly record struct LineSize(float Ascent, float First, float Pitch, float Spacing);
    public struct Glyph { public float Advance, X, Y, W, H, U0, V0, U1, V1; }
    readonly List<(float size, float up, float down, float gap)> faces = []; readonly Dictionary<long, float> advances = []; readonly Dictionary<(long, float), Glyph> glyphs = [];
    readonly float* answer = (float*)System.Runtime.InteropServices.NativeMemory.AllocZeroed(64);
    public int Version;
    static short S(byte[] d, int i) => (short)(d[i] << 8 | d[i + 1]); static int I(byte[] d, int i) => d[i] << 24 | d[i + 1] << 16 | d[i + 2] << 8 | d[i + 3];
    public void Add(byte[] data, float size)
    {
        int head = 0, hhea = 0; for (int i = 0, n = S(data, 4); i < n; i++) { int e = 12 + i * 16; var tag = System.Text.Encoding.ASCII.GetString(data, e, 4); if (tag == "head") head = I(data, e + 8); if (tag == "hhea") hhea = I(data, e + 8); }
        float em = (ushort)S(data, head + 18); faces.Add((size, S(data, hhea + 4) / em, S(data, hhea + 6) / em, S(data, hhea + 8) / em));
    }
    public int Clamp(int f) => Math.Clamp(f, 0, faces.Count - 1);
    public float Size(int f) => faces[f].size;
    public LineSize Metrics(int f, float size)
    {
        if (size <= 0) size = Size(f); var a = faces[f]; float up = MathF.Floor(a.up * size + .5f), sp = (a.up - a.down + a.gap) * size;
        return new(up, up - MathF.Floor(a.down * size + .5f), MathF.Floor(sp + .5f), sp);
    }
    static long Key(int f, int style, int code) => (long)f << 40 | (long)style << 32 | (uint)code;
    public float Advance(int f, int style, int code, float size, float scale)
    {
        var k = Key(f, style, code); if (!advances.TryGetValue(k, out var a)) { Ask(f, style, 0, code); advances[k] = a = answer[0]; }
        return MathF.Floor(a * size * scale + .5f) / scale;
    }
    void Ask(int f, int style, float px, int code) { if (Gpu.Device != null) Gpu.Device.Glyph(f, style, px, code, answer); else answer[0] = .55f; }
    public Glyph Get(int f, int style, int code, float px)
    {
        var k = (Key(f, style, code), px); if (glyphs.TryGetValue(k, out var g)) return g;
        Ask(f, style, px, code);
        if (answer[9] != 0) { Gpu.Flush(); glyphs.Clear(); Version++; Gpu.Device!.Glyph(-1, 0, 0, 0, answer); Ask(f, style, px, code); } // sheet full: draw what is waiting, then start a new one
        g = *(Glyph*)answer; glyphs[k] = g; return g;
    }
}
