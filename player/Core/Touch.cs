using System.Collections.Concurrent;
using System.Runtime.CompilerServices;
using RimWorld;
using RimWorld.Planet;
using UnityEngine;
using Verse;
using InputSystem = UnityEngine.InputSystem.InputSystem;
using Key = UnityEngine.InputSystem.Key;
namespace Player;
/// Feeds fingers, mouse and keys to the game, in order, at most one press or release a frame.
/// The page only says what the fingers did (tap, drag, hold, pinch). What that means is decided here, because only the game knows what is under the finger.
public static class Touch
{
    record struct Item(int Kind, float X, float Y, float A, float B);
    const int MOVE = 0, DOWN = 1, UP = 2, WHEEL = 3, KEY = 4, CHAR = 5, FINGER = 6, GRAB = 7, DROP = 8, PAN = 9, TAP = 10, CANCEL = 11, PLACE = 12, HOLD = 13, STOP = 14, PINCH = 15;
    enum Drag { None, Left, Right, Map, Ghost }
    static readonly ConcurrentQueue<Item> waiting = new(); static readonly Queue<Item> first = new(); static bool started; static Vector2 place; static Drag drag;
    static Vector2 last, speed; static double spedAt; static float Scale => Math.Max(.5f, Prefs.UIScale);
    /// False once the last finger has left the glass. Hover tips would otherwise stay where the finger was.
    public static bool Down = true; static bool hands; static System.Collections.IDictionary? tips;
    public static void DropTips()
    {
        if (hands) { DebugSettings.simulateUsingSteamDeck = true; Prefs.SteamDeckKeyboardMode = true; } // the game's own handheld mode: lists follow the finger, menu lines are taller, the camera comes closer
        if (Down) return; tips ??= typeof(TooltipHandler).GetField("activeTips", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static)?.GetValue(null) as System.Collections.IDictionary; tips?.Clear();
    }
    public static void Add(int kind, float x, float y, float a, float b) => waiting.Enqueue(new(kind, x, y, a, b));
    public static void Feed()
    {
        if (!started) { started = true; InputSystem.BeginFrame(); } bool pressed = false, arrived = false; float zoom = 0; Vector2 at = place; zoom += Coast();
        while (first.TryPeek(out var e) || waiting.TryPeek(out e))
        {
            var p = new Vector2(e.X, Screen.height - 1 - e.Y); if (pressed && e.Kind is DOWN or UP && pressed) break;
            if (e.Kind == DOWN && (arrived || (p - place).magnitude > 3)) { place = p; InputSystem.QueueMouseMove(place); break; } // the game must see the pointer arrive one frame before the press
            if (first.Count > 0) first.Dequeue(); else waiting.TryDequeue(out _);
            switch (e.Kind)
            {
                case MOVE:
                    if (drag == Drag.Map) { Pan(e.X - last.x, e.Y - last.y); last = new(e.X, e.Y); break; }
                    if (drag == Drag.Left && Rolling) { if (!list) { list = true; speed = default; } Track(0, e.Y - last.y); zoom += (e.Y - last.y) / Scale / 120; at = p; } last = new(e.X, e.Y);
                    if (drag == Drag.Ghost) p = Lifted(p);
                    InputSystem.QueueMouseMove(p); arrived |= (p - place).magnitude > 3; place = p; if (pressed) return; break;
                case DOWN: InputSystem.QueueMouseMove(p); InputSystem.QueueMouseButton((int)e.A, true, p); pressed = true; break;
                case UP: InputSystem.QueueMouseMove(p); InputSystem.QueueMouseButton((int)e.A, false, p); pressed = true; break;
                case FINGER: Down = e.A != 0; if (e.B != 0 && !hands) { hands = true; if (Ready) GenUI.ClearLabelWidthCache(); } if (Down && e.B != 0) speed = default; else if (!Down && Time.realtimeSinceStartupAsDouble - spedAt > .09) speed = default; break; // a finger that stopped before it left does not flick
                case WHEEL: zoom += e.A; at = p; break;
                case KEY: InputSystem.QueueKeyChange((Key)(int)e.A, e.B != 0); break;
                case CHAR: InputSystem.QueueTextInput((char)(int)e.A); break;
                case TAP: { var q = Near(e); first.Enqueue(q with { Kind = DOWN, A = 0 }); first.Enqueue(q with { Kind = UP, A = 0 }); break; }
                case GRAB: case HOLD: Begin(e); break;
                case DROP: End(e, false); break;
                case STOP: End(e, true); break;
                case PAN: Pan(e.X, e.Y); break;
                case PINCH: if (!Zoom(e)) { InputSystem.QueueMouseMove(p); place = p; zoom += MathF.Log(e.A) * 12; at = p; } break;
                case CANCEL: if (e.A != 0 || CanCancel) { first.Enqueue(new(KEY, 0, 0, (int)Key.Escape, 1)); first.Enqueue(new(KEY, 0, 0, (int)Key.Escape, 0)); } break;
                case PLACE: first.Enqueue(new(DOWN, place.x, Screen.height - 1 - place.y, 0, 0)); first.Enqueue(new(UP, place.x, Screen.height - 1 - place.y, 0, 0)); break;
            }
            if (e.Kind == KEY && e.B != 0 && first.Count > 0) break; // press and release must fall in different frames
        }
        if (zoom != 0) InputSystem.QueueMouseScroll(new Vector2(0, zoom), at);
    }

    // ---- what is under the finger
    static bool Ready => PlayDataLoader.Loaded && !LongEventHandler.AnyEventNowOrWaiting && Find.UIRoot != null;
    static bool Playing => Ready && Current.ProgramState == ProgramState.Playing && Find.CurrentMap != null;
    static bool OnWorld => Ready && Find.World != null && WorldRendererUtility.WorldSelected;
    static bool OnMap => Playing && !WorldRendererUtility.WorldSelected;
    static Designator? Tool => Playing ? Find.DesignatorManager.SelectedDesignator : null;
    /// Tools that put down one thing at a time. Dragging moves their picture, so it can be placed exactly.
    static bool OneAtATime => Find.DesignatorManager.SelectedStyle is not { } s || s.DrawStyleWorker.SingleCell;
    static bool CanCancel => Ready && (Tool != null || Playing && (Find.Selector.NumSelected > 0 || Find.Targeter.IsTargeting || Find.MainTabsRoot.OpenTab is { } tab && tab != MainButtonDefOf.Inspect) || Find.WindowStack.Windows.Any(w => w.closeOnCancel && w.layer != WindowLayer.GameUI));
    static bool OnPanel(Vector2 ui) => Find.WindowStack.GetWindowAt(ui) != null || OnMap && (Find.ColonistBar.AnyColonistOrCorpseAt(ui) || Find.Selector.NumSelected > 0 && ui.y > UI.screenHeight - 35 - GizmoGridDrawer.HeightDrawnRecently);
    static Vector2 Lifted(Vector2 p) => p + new Vector2(0, 56 * Scale); // the picture is shown above the finger, not under it

    static void Begin(Item e)
    {
        var ui = new Vector2(e.X, e.Y) / Scale; last = new(e.X, e.Y); bool box = e.Kind == HOLD || e.A != 0; drag = Drag.Left; list = false; speed = default;
        if (Ready && !OnPanel(ui))
        {
            if (OnWorld) drag = box ? Drag.Left : Drag.Map;
            else if (OnMap && Tool != null) drag = OneAtATime ? Drag.Ghost : Drag.Left;
            else if (OnMap && !box) drag = Drag.Map;
            else if (OnMap && e.Kind == HOLD && Find.Selector.SelectedPawns.Any(p => p.Drafted)) drag = Drag.Right; // fighters line up along the drag
        }
        if (drag is Drag.Left or Drag.Right) first.Enqueue(e with { Kind = DOWN, A = drag == Drag.Right ? 1 : 0 });
    }
    static void End(Item e, bool stop)
    {
        var was = drag; drag = Drag.None; if (stop) speed = default; if (was is not (Drag.Left or Drag.Right)) return;
        if (stop && Playing) { Find.DesignatorManager.Dragger.EndDrag(); Find.Selector.dragBox.active = false; }
        first.Enqueue(e with { Kind = UP, A = was == Drag.Right ? 1 : 0 });
    }
    /// Moves a tap that just missed a person or animal onto them. Zoomed out, they are smaller than a fingertip.
    static Item Near(Item e)
    {
        var ui = new Vector2(e.X, e.Y) / Scale; if (!OnMap || Tool != null || OnPanel(ui) || ui.x < 190 || ui.x > UI.screenWidth - 210 || ui.y < 90 || ui.y > UI.screenHeight - 40) return e;
        Pawn? best = null; float near = 24; var map = Find.CurrentMap; Vector2 to = default;
        foreach (var p in map.mapPawns.AllPawnsSpawned) { if (p.Position.Fogged(map)) continue; var s = p.DrawPos.MapToUIPosition(); float far = (s - ui).magnitude - (p.IsColonistPlayerControlled ? 6 : 0); if (far < near) { near = far; best = p; to = s; } }
        return best == null ? e : e with { X = to.x * Scale, Y = to.y * Scale };
    }

    // ---- moving the map with the fingers, exactly as far as they moved
    [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "desiredDollyRaw")] static extern ref Vector2 Dolly(CameraDriver c);
    [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "rootPos")] static extern ref Vector3 Root(CameraDriver c);
    [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "rootSize")] static extern ref float Size(CameraDriver c);
    [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "desiredSize")] static extern ref float Wanted(CameraDriver c);
    [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "desiredRotationRaw")] static extern ref Vector2 Turn(WorldCameraDriver c);
    static void Pan(float dx, float dy) { list = false; Track(dx, dy); Shift(dx, dy); }
    static void Track(float dx, float dy)
    {
        double now = Time.realtimeSinceStartupAsDouble, dt = Math.Clamp(now - spedAt, .004, .1); spedAt = now; speed = Vector2.Lerp(speed, new Vector2(dx, dy) / (float)dt, .4f);
    }
    static void Shift(float dx, float dy)
    {
        if (OnWorld) { Turn(Find.WorldCameraDriver) += new Vector2(-dx, dy) / Scale / GenWorldUI.CurUITileSize() * .273f; return; }
        if (!OnMap || Find.WindowStack.WindowsPreventCameraMotion) return; Dolly(Find.CameraDriver) += new Vector2(-dx, dy) / Scale / UI.CurUICellSize();
    }
    // The game has touch scrolling for handhelds, but this version reads the movement twice and the first reading uses it up. So its lists are moved here, as far as the finger moved.
    static bool list; static System.Reflection.FieldInfo? view, far;
    static bool Rolling
    {
        get
        {
            const System.Reflection.BindingFlags own = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static; var t = typeof(Verse.Steam.SteamDeck);
            view ??= t.GetField("currentScrollView", own); far ??= t.GetField("scrollMouseTraveledEnoughDist", own); return hands && view?.GetValue(null) != null && far?.GetValue(null) is true;
        }
    }
    /// After a flick the map or list glides on for a moment. Returns how far a list should still scroll.
    static float Coast()
    {
        if (Down || speed == default) return 0; float dt = Math.Min(Time.unscaledDeltaTime, .05f); if (Time.realtimeSinceStartupAsDouble - spedAt > 1.2 || speed.magnitude < 40) { speed = default; return 0; }
        float roll = list ? speed.y * dt / Scale / 120 : 0; if (!list) Shift(speed.x * dt, speed.y * dt); speed *= MathF.Exp(-(list ? 3 : 5) * dt); return roll;
    }
    static bool Zoom(Item e)
    {
        if (OnWorld || !OnMap) return false; if (Find.WindowStack.WindowsPreventCameraMotion) return true; var c = Find.CameraDriver; float was = Size(c), now = Math.Clamp(was / e.A, c.config.sizeRange.min, c.config.sizeRange.max);
        var off = new Vector2(e.X - Screen.width / 2f, Screen.height / 2f - e.Y) * 2 / Screen.height; Root(c) += new Vector3(off.x, 0, off.y) * (was - now); Size(c) = Wanted(c) = now; return true; // the point between the fingers stays there
    }

    /// What the buttons beside the map should show. 1 playing, 2 paused, 4 a tool is chosen, 8 it can be turned, 16 it places one thing at a time, 32 something can be cancelled, 64 people who can be drafted are selected, 128 they are drafted, then the speed.
    public static int State()
    {
        if (!Playing) return 0; int s = 1; var tm = Find.TickManager; if (tm.Paused) s |= 2; s |= (int)tm.CurTimeSpeed << 8; if (CanCancel) s |= 32;
        if (Tool is { } t) { s |= 4; if (t is Designator_Place { PlacingDef: ThingDef { rotatable: true } }) s |= 8; if (OneAtATime) s |= 16; }
        else if (OnMap) { var own = Find.Selector.SelectedPawns.Where(p => p.drafter != null && p.IsColonistPlayerControlled); if (own.Any()) { s |= 64; if (own.All(p => p.Drafted)) s |= 128; } }
        return s;
    }
}
