# iPad player (working title)

An empty player for a game you own. It contains no game code, art, sound or text.
You import your own original files once on the device, and it runs them unmodified.

- `player/Core`: the host. Implements the engine-facing interfaces (sound, scenes, frame loop).
- `player/Desktop`: test runner on standard .NET, no window: `Desktop <gameDir> <saveDir> [frames] [--play]`
- `work/`: private working copy of the game files. Never committed, never shared.

## Proven so far (2026-12-23, PC only)
- RimWorld 1.7.5041, unmodified, on standard .NET 10: menu in 3 to 7 s, a 250x250 map generated, 6,000 ticks at 0.34 ms each, no errors in the game's log.
- Memory in play: 591 MB managed, 985 MB in total (64-bit, no pictures or sound loaded).

## Not proven yet
- The same in a browser runtime, drawing, touch, sound, import, offline use, and a real iPad.
