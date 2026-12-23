using System.Collections.Concurrent;
using UnityEngine;
using InputSystem = UnityEngine.InputSystem.InputSystem;
namespace Player;
/// Feeds taps, drags, scrolling and keys to the game, in order, at most one press or release a frame.
public static class Touch
{
    record struct Item(int Kind, float X, float Y, float A, float B);
    static readonly ConcurrentQueue<Item> waiting = new(); static bool started; static Vector2 place;
    /// False once the last finger has left the glass. Hover tips would otherwise stay where the finger was.
    public static bool Down = true; static System.Collections.IDictionary? tips;
    public static void DropTips() { if (Down) return; tips ??= typeof(Verse.TooltipHandler).GetField("activeTips", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static)?.GetValue(null) as System.Collections.IDictionary; tips?.Clear(); }
    public static void Add(int kind, float x, float y, float a, float b) => waiting.Enqueue(new(kind, x, y, a, b));
    public static void Feed()
    {
        if (!started) { started = true; InputSystem.BeginFrame(); } bool pressed = false, arrived = false; float zoom = 0; Vector2 at = default;
        while (waiting.TryPeek(out var e))
        {
            if (pressed && e.Kind is 1 or 2 && pressed) break; if (e.Kind == 1 && (arrived || (new Vector2(e.X, Screen.height - 1 - e.Y) - place).magnitude > 3)) { place = new Vector2(e.X, Screen.height - 1 - e.Y); InputSystem.QueueMouseMove(place); break; } // the game must see the pointer arrive one frame before the press
            waiting.TryDequeue(out _); var p = new Vector2(e.X, Screen.height - 1 - e.Y);
            switch (e.Kind)
            {
                case 0: InputSystem.QueueMouseMove(p); arrived |= (p - place).magnitude > 3; place = p; if (pressed) return; break;
                case 1: InputSystem.QueueMouseMove(p); InputSystem.QueueMouseButton((int)e.A, true, p); pressed = true; break;
                case 2: InputSystem.QueueMouseMove(p); InputSystem.QueueMouseButton((int)e.A, false, p); pressed = true; break;
                case 6: Down = e.A != 0; break;
                case 3: zoom += e.A; at = p; break;
                case 4: InputSystem.QueueKeyChange((UnityEngine.InputSystem.Key)(int)e.A, e.B != 0); break;
                case 5: InputSystem.QueueTextInput((char)(int)e.A); break;
            }
        }
        if (zoom != 0) InputSystem.QueueMouseScroll(new Vector2(0, zoom), at);
    }
}
