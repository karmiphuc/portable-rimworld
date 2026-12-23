# Homestead Player

An empty player for a game you own. It contains no game code, art, sound or text.
You import your own original RimWorld files once on the device, and it runs them unmodified, offline.
Personal use only: never share the game pack or a build that contains game files. Not made or endorsed by Ludeon Studios.

## Use
1. On the PC, open the page and choose the RimWorld folder, then "Save game pack for iPad". Or: `node tools/make-pack.mjs "<game folder>" dist-private/game.ownpack`
2. Copy `game.ownpack` to the iPad (iCloud Drive, cable or USB stick).
3. On the iPad (iPadOS 17 or newer), open the page in Safari, Share > Add to Home Screen, open it from there, choose the pack, press Play.

Touch: one finger taps and drags, hold for a right click, two fingers move the map, pinch zooms. Leaving the app saves the colony as "Autosave-iPad".

## Parts
- `player/Core`: the host (drawing, text, touch, sound, scenes, frame loop). `player/Web`: the browser version. `player/Desktop`: windowless test runner.
- `tools/build.sh` builds `work/web/wwwroot` and stops if any game file got in. `tools/serve.mjs` is the test server for this computer only.
- `tools/webkit-test.mjs` runs the game in WebKit; `tools/shader-check.mjs` lists shader pairs for a compile check.
- `work/`, `dist-private/`: private copies. Never committed, never shared.
- Page switches for tests: `?debug` shows the log, `?auto` starts at once, `?nobc` acts like a device without PC texture formats, `?stay` keeps running when hidden, `?nosw` skips offline storage.

## How memory is kept down
Sounds stay in storage until played, music streams, unused menu backdrops are left out, huge pictures are shrunk, and the PC-only picture sheets are skipped.

## Known limits
- No Steam (it cannot exist on an iPad): no Workshop or achievements. The game treats this as "Steam not running".
- Post effects, sound filters, videos and mods are not supported. Expansions can be included but are untested.
- Older iPads (before iPadOS 18.4) may not be able to decode the game's sounds and then play silently.
