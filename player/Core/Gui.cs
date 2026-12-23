using System.Runtime.CompilerServices;
using UnityEngine;
using UnityStubs;
using UnityStubs.Internal;
using UnityStubs.Gui;
using Waylith.Assets;
using Waylith.UnityCompat;
namespace Player;
/// Draws the game's windows, buttons and text, and sends taps and keys to them.
public sealed class Gui : IGuiBackend
{
    struct Box { public float L, T, R, B; public readonly bool Empty => R <= L || B <= T; }
    static Box Cut(Box a, Box b) => new() { L = Math.Max(a.L, b.L), T = Math.Max(a.T, b.T), R = Math.Min(a.R, b.R), B = Math.Min(a.B, b.B) };
    static readonly Box All = new() { L = -1e9f, T = -1e9f, R = 1e9f, B = 1e9f };
    record struct Group(Rect Rect, Vector2 Origin, Vector2 Before, Box Clip);
    readonly Fonts fonts = new(); readonly List<Group> groups = []; readonly List<Box> clips = [];
    Box clip = All, area = All; Vector2 origin, pointer; float a = 1, b, c, d = 1, tx, ty, scale = 1; bool turned, drawing, active; int depth;
    List<Box> windows = [], before = []; bool overWindow;
    readonly Dictionary<(int, float, FontStyle, string, float, bool, float), TextLayout> layouts = [];
    public Gui(string dataPath)
    {
        foreach (var (file, size) in new[] { ("Calibri_tiny.TTF", 12f), ("Arial_medium.ttf", 14f), ("Arial_medium.ttf", 21f) }) fonts.Add(FontFile(dataPath, file), size);
    }
    public static byte[] FontFile(string dataPath, string name) => ContentPack.TryReadFile(Path.Combine(dataPath, "Resources", "Fonts", name), out var data) ? data : throw new FileNotFoundException("Font missing from the imported files: " + name);

    // ---- passes
    readonly Event ev = new(); readonly ConditionalWeakTable<object, StrongBox<int>> slots = new(); int nextSlot = 1; Vector2 lastPointer; Vector2 moved; readonly List<char> typed = []; bool hooked;
    static readonly KeyCode[] Keys = Enum.GetValues<KeyCode>().Distinct().Where(k => k != KeyCode.None && !(k >= KeyCode.Mouse0 && k <= KeyCode.Mouse6) && k < KeyCode.JoystickButton0).ToArray();
    static bool IsEditing(KeyCode k) => k is KeyCode.Backspace or KeyCode.Delete or KeyCode.LeftArrow or KeyCode.RightArrow or KeyCode.UpArrow or KeyCode.DownArrow or KeyCode.Home or KeyCode.End or KeyCode.PageUp or KeyCode.PageDown or KeyCode.Return or KeyCode.KeypadEnter or KeyCode.Escape or KeyCode.Tab;
    static bool IsModifier(KeyCode k) => k >= KeyCode.RightShift && k <= KeyCode.LeftApple;
    static EventModifiers Mods()
    {
        EventModifiers m = 0; if (Down(KeyCode.LeftShift, KeyCode.RightShift)) m |= EventModifiers.Shift; if (Down(KeyCode.LeftControl, KeyCode.RightControl)) m |= EventModifiers.Control;
        if (Down(KeyCode.LeftAlt, KeyCode.RightAlt)) m |= EventModifiers.Alt; if (Down(KeyCode.LeftApple, KeyCode.RightApple)) m |= EventModifiers.Command; return m;
        static bool Down(KeyCode x, KeyCode y) => RawKeys.GetKey(x) || RawKeys.GetKey(y);
    }
    static Vector2 Pointer() { var p = Input.mousePosition; return new(p.x, Screen.height - 1f - p.y); }
    public static bool WantsText => TextFocus.CapturesText;
    public void SendInput()
    {
        if (!hooked && UnityEngine.InputSystem.Keyboard.current is { } kb) { kb.onTextInput += typed.Add; hooked = true; }
        var p = Pointer(); moved = p - lastPointer; lastPointer = p; var m = Mods(); active = true;
        for (int i = 0; i < 3; i++) if (Input.GetMouseButtonDown(i)) { Pass(EventType.Layout, p, m); Pass(EventType.MouseDown, p, m, i, clicks: Clicks(p, i)); }
        if (moved != Vector2.zero) for (int i = 0; i < 3; i++) if (Input.GetMouseButton(i) && !Input.GetMouseButtonDown(i)) { Pass(EventType.Layout, p, m); Pass(EventType.MouseDrag, p, m, i); }
        for (int i = 0; i < 3; i++) if (Input.GetMouseButtonUp(i)) { Pass(EventType.Layout, p, m); Pass(EventType.MouseUp, p, m, i); if (i == 0) GUIUtility.hotControl = 0; }
        if (typed.Count > 0) { var t = typed.ToArray(); typed.Clear(); foreach (var ch in t) Key(EventType.KeyDown, KeyCode.None, ch); }
        foreach (var k in Keys)
        {
            if (RawKeys.GetKeyUp(k)) Key(EventType.KeyUp, k, '\0');
            if (IsModifier(k) ? !RawKeys.GetKeyDown(k) : !RawKeys.GetKeyDownOrRepeat(k)) continue;
            bool shortcut = (m & EventModifiers.Control) != 0 && k is KeyCode.A or KeyCode.C or KeyCode.V or KeyCode.X && TextFocus.Consumes(k);
            if (IsEditing(k) || IsModifier(k) || shortcut || !TextFocus.CapturesText && !TextFocus.Consumes(k)) Key(EventType.KeyDown, k, '\0');
        }
        var s = Input.mouseScrollDelta; if (s != Vector2.zero) { Pass(EventType.Layout, p, m); moved = new Vector2(-s.x, -s.y) * 3; Pass(EventType.ScrollWheel, p, m); }
        active = false;
        void Key(EventType t, KeyCode k, char ch) { Pass(EventType.Layout, p, m); Pass(t, p, m, key: k, ch: ch); }
    }
    double lastClick; Vector2 clickAt; int clicks;
    int Clicks(Vector2 p, int button) { double t = Time.realtimeSinceStartupAsDouble; clicks = button == 0 && t - lastClick < .35 && (p - clickAt).magnitude < 24 * Math.Max(1, Screen.width / 1366f) ? clicks + 1 : 1; lastClick = t; clickAt = p; return clicks; }
    public void Draw()
    {
        active = true; clip = area = new Box { R = Screen.width, B = Screen.height }; var p = Pointer(); var m = Mods();
        Pass(EventType.Layout, p, m); drawing = true; Pass(EventType.Repaint, p, m); drawing = false; active = false;
    }
    void Pass(EventType type, Vector2 p, EventModifiers m, int button = 0, int clicks = 0, KeyCode key = KeyCode.None, char ch = '\0')
    {
        ev.type = type; ev.rawType = type; ev.button = button; ev.clickCount = clicks; ev.keyCode = key; ev.character = ch; ev.delta = type == EventType.Layout ? Vector2.zero : moved; ev.modifiers = m;
        ev.shift = (m & EventModifiers.Shift) != 0; ev.alt = (m & EventModifiers.Alt) != 0; Event.current = ev;
        GUI.matrix = Matrix4x4.identity; GUI.tooltip = ""; GUIUtility.ResetControlIds(); GUIUtility.ResetGlobalState();
        pointer = p; (windows, before) = (before, windows); windows.Clear(); depth = 0; overWindow = before.Any(w => Inside(w, p)); Reset(); Mouse();
        bool hidden = false;
        try
        {
            GUI.DispatchInputToWindows();
            if (overWindow && ev.rawType is EventType.MouseDown or EventType.MouseUp or EventType.MouseDrag or EventType.ScrollWheel && overWindow) { ev.type = EventType.Used; hidden = true; }
            UnityRuntime.Current?.World.DispatchOnGUI(type == EventType.Repaint, Begin, End);
            GUI.ProcessPendingWindows();
        }
        catch (Exception e) { GUI.ClearPendingWindows(); Console.WriteLine("[gui] " + e); }
        finally { if (hidden && ev.rawType != EventType.Used) ev.type = ev.rawType; Reset(); }
    }
    void Begin(object o)
    {
        GUI.matrix = Matrix4x4.identity; Reset(); if (!slots.TryGetValue(o, out var s)) slots.Add(o, s = new(nextSlot++));
        GUIUtility.ResetControlIds(1000 + s.Value % 20000 * 100000); GUILayoutUtility.BeginBehaviourGUI(((UnityEngine.Object)o).GetInstanceID());
    }
    static void End(object o) => GUILayoutUtility.EndBehaviourGUI();
    void Reset() { groups.Clear(); clips.Clear(); clip = All; origin = default; SetMatrix(Matrix4x4.identity); }

    // ---- coordinates
    static bool Inside(Box q, Vector2 p) => p.x >= q.L && p.x <= q.R && p.y >= q.T && p.y <= q.B;
    Vector2 At(float x, float y) { x += origin.x; y += origin.y; return new(a * x + b * y + tx, c * x + d * y + ty); }
    Vector2 Back(Vector2 p) { float det = a * d - b * c, x = p.x - tx, y = p.y - ty; return new((d * x - b * y) / det - origin.x, (a * y - c * x) / det - origin.y); }
    static float R(float v) => MathF.Floor(v + .5f);
    static float Sane(float v) => float.IsNaN(v) ? 0 : Math.Clamp(v, -1e7f, 1e7f);
    Box Bounds(Rect r)
    {
        float x0 = Sane(r.x), y0 = Sane(r.y), x1 = Sane(r.x + r.width), y1 = Sane(r.y + r.height); Vector2 p = At(x0, y0), q = At(x1, y1);
        if (!turned) return new Box { L = p.x, T = p.y, R = q.x, B = q.y }; Vector2 u = At(x1, y0), v = At(x0, y1);
        return new Box { L = Mathf.Min(p.x, q.x, u.x, v.x), T = Mathf.Min(p.y, q.y, u.y, v.y), R = Mathf.Max(p.x, q.x, u.x, v.x), B = Mathf.Max(p.y, q.y, u.y, v.y) };
    }
    static Box Snap(Box q) => new() { L = R(q.L + .01f), T = R(q.T + .01f), R = R(q.R + .01f), B = R(q.B + .01f) };
    public void SetMatrix(Matrix4x4 m)
    {
        a = m.m00; b = m.m01; c = m.m10; d = m.m11; tx = m.m03; ty = m.m13; scale = MathF.Sqrt(a * a + c * c); if (scale == 0) { a = d = scale = 1; b = c = 0; }
        turned = b != 0 || c != 0 || a < 0 || d < 0; Mouse();
    }
    void Mouse() { if (Event.current is { } e) { MouseOutsideHitClip = groups.Count > 0 && !Inside(clip, pointer); e.mousePosition = Back(pointer); } }
    void Push(Rect r, Vector2 by)
    {
        if (!active) return; groups.Add(new(r, default, origin, clip)); var q = Bounds(r); clip = Cut(clip, turned ? q : Snap(q)); origin += by;
        if (!turned) { var p = At(0, 0); origin += Back(new Vector2(R(p.x), R(p.y))); }
        groups[^1] = groups[^1] with { Origin = origin }; Mouse();
    }
    public void PushGroup(Rect rect) => Push(rect, rect.position);
    public void PushScrollView(Rect clipRect, Vector2 contentOffset) => Push(clipRect, contentOffset);
    public void PopGroup() { if (!active || groups.Count == 0) return; origin = groups[^1].Before; clip = groups[^1].Clip; groups.RemoveAt(groups.Count - 1); Mouse(); }
    public void GetGroup(int index, out Rect rect, out Vector2 contentOrigin) { rect = groups[index].Rect; contentOrigin = groups[index].Origin; }
    public int GroupCount => groups.Count;
    public bool MouseOutsideHitClip { get; private set; }
    public bool InlineControlsObscured => depth == 0 && overWindow;
    public void BeginWindowContent(Rect windowRect) { if (active) { windows.Add(Bounds(windowRect)); depth++; } }
    public void EndWindowContent() { if (depth > 0) depth--; }
    public void PushClipRect(Rect rect) { if (active) { clips.Add(clip); clip = Cut(clip, Bounds(rect)); } }
    public void PopClipRect() { if (clips.Count > 0) { clip = clips[^1]; clips.RemoveAt(clips.Count - 1); } }
    public Vector2 ScreenToGuiPoint(Vector2 p) => Back(p);
    public Vector2 GuiToDevicePoint(Vector2 p) => At(p.x, p.y);
    public Vector2 GuiToScreenPoint(Vector2 p) => new(origin.x + a * p.x + b * p.y + tx, origin.y + c * p.x + d * p.y + ty);

    // ---- pictures
    int lastTexture = int.MinValue, lastKind, open = -1, target; Box lastClip;
    static uint Pack(Color q) { static uint B(float v) => (uint)(Math.Clamp(v, 0, 1) * 255 + .5f); return B(q.r) | B(q.g) << 8 | B(q.b) << 16 | B(q.a) << 24; }
    bool Start(int texture, int kind, out Span<Gpu.Vertex> v)
    {
        var k = Cut(clip, target == 0 ? area : All); if (!drawing || k.Empty) { v = default; return false; }
        v = Gpu.Quad(out int index);
        if (open >= 0 && texture == lastTexture && kind == lastKind && k.L == lastClip.L && k.T == lastClip.T && k.R == lastClip.R && k.B == lastClip.B && Gpu.Extend(open, index)) return true;
        var s = Gpu.Command(9); s[0] = Gpu.Quads; s[1] = texture; s[2] = kind; s[3] = index; s[4] = 1; s[5] = (int)R(Math.Max(k.L, -9e6f)); s[6] = (int)R(Math.Max(k.T, -9e6f)); s[7] = (int)R(Math.Min(k.R, 9e6f)); s[8] = (int)R(Math.Min(k.B, 9e6f));
        open = Gpu.Position - 9; lastTexture = texture; lastKind = kind; lastClip = k; return true;
    }
    static void Set(ref Gpu.Vertex v, Vector2 p, float u, float w, uint q) { v.X = p.x; v.Y = p.y; v.U = u; v.V = w; v.Color = q; }
    void Four(int texture, int kind, Vector2 p0, Vector2 p1, Vector2 p2, Vector2 p3, float u0, float v0, float u1, float v1, uint q)
    {
        if (!Start(texture, kind, out var v)) return; Set(ref v[0], p0, u0, v0, q); Set(ref v[1], p1, u1, v0, q); Set(ref v[2], p2, u1, v1, q); Set(ref v[3], p3, u0, v1, q);
    }
    void Picture(int texture, int kind, Rect r, float u0, float v0, float u1, float v1, Color color)
    {
        if (r.width == 0 || r.height == 0 || color.a <= 0) return; uint q = Pack(color);
        if (turned) { Four(texture, kind, At(r.x, r.y), At(r.xMax, r.y), At(r.xMax, r.yMax), At(r.x, r.yMax), u0, v0, u1, v1, q); return; }
        if (r.width < 0) { r.x += r.width; r.width = -r.width; (u0, u1) = (u1, u0); } if (r.height < 0) { r.y += r.height; r.height = -r.height; (v0, v1) = (v1, v0); }
        Vector2 p = At(r.x, r.y), e = At(r.xMax, r.yMax) - p; p = new(R(p.x + .01f), R(p.y + .01f)); e = p + new Vector2(Math.Max(1, R(e.x)), Math.Max(1, R(e.y)));
        if (e.x <= clip.L || p.x >= clip.R || e.y <= clip.T || p.y >= clip.B) return;
        Four(texture, kind, p, new(e.x, p.y), e, new(p.x, e.y), u0, v0, u1, v1, q);
    }
    public void DrawTexture(Rect rect, Texture image, ScaleMode mode, Color color)
    {
        if (!drawing || image is null) return; float u = 0, v = 0, iw = image.width, ih = image.height;
        if (mode != ScaleMode.StretchToFill && iw > 0 && ih > 0 && rect.width > 0 && rect.height > 0)
        {
            float have = rect.width / rect.height, want = iw / ih;
            if (mode == ScaleMode.ScaleToFit) rect = want > have ? new(rect.x, rect.y + (rect.height - rect.width / want) / 2, rect.width, rect.width / want) : new(rect.x + (rect.width - rect.height * want) / 2, rect.y, rect.height * want, rect.height);
            else if (want > have) u = (1 - have / want) / 2; else v = (1 - want / have) / 2;
        }
        Picture(Textures.Id(image), 0, rect, u, v, 1 - u, 1 - v, color);
    }
    public void DrawTextureWithTexCoords(Rect rect, Texture image, Rect t, Color color) { if (drawing && image is not null) Picture(Textures.Id(image), 0, rect, t.x, 1 - t.yMax, t.xMax, 1 - t.y, color); }
    public void DrawTextureWithMaterial(Rect rect, Texture image, Rect t, Color color, Material material, Waylith.Rendering.Material pass)
    {
        if (!drawing || image is null) return; var name = material?.shader?.name ?? ""; if (material != null && material.HasProperty("_Color")) color *= material.color;
        int kind = 0; if (name.Contains("Cutout") && material!.HasProperty("_MaskTex") && material.GetTexture("_MaskTex") is { } mask) { kind = Gpu.Masked(Textures.Id(mask), Pack(material.HasProperty("_ColorTwo") ? material.GetColor("_ColorTwo") : Color.white)); }
        else if (name.Contains("Gray") || name.Contains("Desat")) kind = 1;
        Picture(Textures.Id(image), kind, rect, t.x, 1 - t.yMax, t.xMax, 1 - t.y, color);
    }
    public void FillRect(Rect r, Color color)
    {
        if (!drawing || color.a <= 0 || r.width == 0 || r.height == 0) return;
        Four(Textures.White, 0, At(r.x, r.y), At(r.xMax, r.y), At(r.xMax, r.yMax), At(r.x, r.yMax), 0, 0, 1, 1, Pack(color));
    }
    public void FillRectRounded(Rect rect, Color color, float rounding) => FillRect(rect, color);
    public void DrawTextureQuad(Vector2 p0, Vector2 p1, Vector2 p2, Vector2 p3, Texture image, Color color)
    {
        if (drawing && color.a > 0) Four(Textures.Id(image), 0, At(p0.x, p0.y), At(p1.x, p1.y), At(p2.x, p2.y), At(p3.x, p3.y), 0, 0, 1, 1, Pack(color));
    }
    public void DrawPrimitives(int mode, ReadOnlySpan<GuiVertex> s, Texture texture, bool screenSpace)
    {
        if (!drawing) return; int id = texture is null ? Textures.White : Textures.Id(texture);
        Vector2 P(in GuiVertex g) => screenSpace ? g.position : At(g.position.x, g.position.y);
        static uint Q(in GuiVertex g) => (uint)(g.color.r | g.color.g << 8 | g.color.b << 16 | g.color.a << 24);
        if (mode is 1 or 2) { for (int i = 0; i + 1 < s.Length; i += mode == 1 ? 2 : 1) { Vector2 p = P(s[i]), q = P(s[i + 1]), n = (q - p).normalized; n = new Vector2(-n.y, n.x) * .5f * Math.Max(1, scale); Four(Textures.White, 0, p + n, q + n, q - n, p - n, 0, 0, 1, 1, Q(s[i + 1])); } return; }
        int size = mode == 7 ? 4 : 3, step = mode == 5 ? 1 : size;
        for (int i = 0; i + size <= s.Length; i += step) { if (!Start(id, 0, out var v)) return; for (int k = 0; k < 4; k++) { ref readonly var g = ref s[i + Math.Min(k, size - 1)]; Set(ref v[k], P(g), g.uv.x, 1 - g.uv.y, Q(g)); } }
    }
    public void ActiveRenderTextureChanged(RenderTexture rt) { if (!drawing) return; target = rt is null ? 0 : Textures.Target(rt); Gpu.To(target, null); open = -1; }
    public void Seal() => open = -1; // something else was drawn in between

    // ---- text
    TextLayout Layout(int font, float size, FontStyle style, string text, float wrap, bool rich)
    {
        font = fonts.Clamp(font); var key = (font, size, style, text ?? "", wrap < 0 ? -1 : wrap, rich, scale); if (layouts.TryGetValue(key, out var l)) return l;
        if (layouts.Count > 6000) layouts.Clear(); return layouts[key] = TextLayout.Build(fonts, font, size, style, text ?? "", wrap, rich, scale);
    }
    public Vector2 MeasureText(int font, float size, FontStyle style, string text, float wrap, bool rich = true) { var l = Layout(font, size, style, text, wrap, rich); return new(l.Width, l.Height); }
    public float LineSpacing(int font, float size) => fonts.Metrics(fonts.Clamp(font), size).Spacing;
    public void FontMetrics(int font, out float importSize, out float ascent, out float lineSpacing) { font = fonts.Clamp(font); var m = fonts.Metrics(font, 0); importSize = fonts.Size(font); ascent = m.Ascent; lineSpacing = m.Spacing; }
    public int RegisterFont(string name, byte[] data, float importSize, int renderingMode) => 1;
    public void UnregisterFont(int fontIndex) { }
    public void SetTextLanguage(string languageFolderName) { }
    public int TextIndexAt(int font, float size, FontStyle style, string text, float wrap, Vector2 local, bool rich = true) => Layout(font, size, style, text, wrap, rich).IndexAt(local);
    public Vector2 TextCursorPos(int font, float size, FontStyle style, string text, float wrap, int index, out float lineHeight, bool rich = true) { var l = Layout(font, size, style, text, wrap, rich); lineHeight = l.Lines[l.LineOf(index)].Pitch; return l.PositionOf(index); }
    public void TextSelectionRects(int font, float size, FontStyle style, string text, float wrap, int from, int to, List<Rect> rects, bool rich = true)
    {
        rects.Clear(); if (string.IsNullOrEmpty(text) || to <= from) return; var l = Layout(font, size, style, text, wrap, rich); int first = l.LineOf(from), last = l.LineOf(to);
        for (int i = first; i <= last; i++) { float x0 = i == first ? l.PositionOf(from).x : 0, x1 = i == last ? l.PositionOf(to).x : Math.Max(4, l.Lines[i].Width); rects.Add(new Rect(x0, l.Lines[i].Top, Math.Max(0, x1 - x0), l.Lines[i].Pitch)); }
    }
    public void DrawText(Rect r, string text, int font, float size, FontStyle style, TextAnchor anchor, bool wordWrap, Color color, Rect cut = default, bool rich = true)
    {
        if (!drawing || string.IsNullOrEmpty(text)) return; font = fonts.Clamp(font); var l = Layout(font, size, style, text, wordWrap ? r.width : -1, rich); int across = (int)anchor % 3, down = (int)anchor / 3;
        float top = r.y + (down == 0 ? 0 : (r.height - l.Height) * (down == 1 ? .5f : 1)); var keep = clip; if (cut.width > 0) { var q = Bounds(cut); if (!turned) q.B += 3 * scale; clip = Cut(clip, q); }
        uint basic = Pack(color); var o = turned ? default : At(0, 0); if (!turned) o = new(R(o.x), R(o.y));
        for (int n = 0; n < l.Lines.Length; n++)
        {
            ref var line = ref l.Lines[n]; float x = r.x + (across == 0 ? 0 : (r.width - line.Width) * (across == 1 ? .5f : 1)), y = top + line.Top;
            if (cut.width > 0 && n > 0 && y + line.FirstLine > cut.yMax + .5f) break;
            if (!turned) { float py = o.y + R(d * y); if (py > clip.B) break; if (py + (line.Pitch + 4) * scale < clip.T) continue; }
            for (int i = line.First; i < line.First + line.Count; i++)
            {
                ref var ch = ref l.Chars[i]; var g = fonts.Get(font, ch.Style, ch.Code, ch.Size * scale); if (g.W <= 0) continue;
                uint q = basic; if (ch.Tinted) q = (uint)(ch.Tint.r | ch.Tint.g << 8 | ch.Tint.b << 16) | (uint)(ch.Tint.a * color.a + .5f) << 24;
                if (turned) { float k = 1 / scale, gx = x + ch.X + g.X * k, gy = y + line.Ascent + g.Y * k, gw = g.W * k, gh = g.H * k; Four(Textures.Glyphs, 0, At(gx, gy), At(gx + gw, gy), At(gx + gw, gy + gh), At(gx, gy + gh), g.U0, g.V0, g.U1, g.V1, q); }
                else { float px = o.x + R(a * x) + R(ch.X * scale) + g.X, py = o.y + R(d * y) + R(line.Ascent * scale) + g.Y; Four(Textures.Glyphs, 0, new(px, py), new(px + g.W, py), new(px + g.W, py + g.H), new(px, py + g.H), g.U0, g.V0, g.U1, g.V1, q); }
            }
        }
        clip = keep;
    }
}
