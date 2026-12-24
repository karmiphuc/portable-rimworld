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

## Putting the player online
An iPad installs web apps only from an HTTPS address. `publish-player.cmd` uploads the empty player to your own Cloudflare Pages account and prints the address. It stops if any game file is in the upload.
`node tools/publish.mjs --check` checks without uploading, `--local` serves it on this PC as Cloudflare would, and `tools/offline-test.mjs` then installs it, imports the pack, goes offline and starts the game.

## Mods
`mods.txt` lists the mods to include, by package id. Mods are read from your own folders, never changed there, and end up only in your private pack:

    node tools/prepare-mods.mjs work/game/IpadMods mods.txt "<RimWorld>/Mods" "<Steam>/steamapps/workshop/content/294100"
    node tools/make-pack.mjs "<RimWorld>" dist-private/game.ownpack - work/game/IpadMods

Mods that need Harmony cannot run: Harmony rewrites compiled code in memory, which browsers do not allow. The tool names and skips them.

## Speed
On the first start the player switches off plant sway, screen shake, smooth camera jumps, edge scrolling and gravship scenes, and autosaves every 3 days with 2 files. All of it can be switched back in the game's options.
A new game starts with a 15% planet and a 200x200 map; larger ones can be chosen on the game's own screens. The tutorial keeps its own sizes.
Memory is the tightest limit on an iPad. Large temporary buffers are given back at once, browser memory grows in small steps, and `player/Core/Leftovers.cs` empties map data that the game keeps but never reads again. A session with the suggested sizes (new game, planet view, save, load) peaks at 575 MB instead of 850 MB. `Census` in `player/Web/Census.cs` lists what is held in memory.

It draws 60 pictures a second while you touch, 30 while you watch and 15 while paused. `tools/bench.mjs` compares runtime settings on the same map; `tools/webkit-drive.mjs` lets you play in Safari's engine from a script.

## Known limits
- No Steam (it cannot exist on an iPad): no Workshop or achievements. The game treats this as "Steam not running".
- Post effects, sound filters and videos are not supported. Expansions can be included but are untested.
- Older iPads (before iPadOS 18.4) may not be able to decode the game's sounds and then play silently.
