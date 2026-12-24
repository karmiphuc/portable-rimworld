# Portable RimWorld (Open RimWorld Web)

An empty player for a game you own. It contains no game code, art, sound or text.
You import your own original RimWorld files once on the device, and it runs them unmodified, offline.
Personal use only: never share the game pack or a build that contains game files. Not made or endorsed by Ludeon Studios.

## Use
1. On the PC, open the page and choose the RimWorld folder, then "Save game pack for iPad". Or: `node tools/make-pack.mjs "<game folder>" dist-private/game.ownpack`
   The pack holds a few songs; tick the box for all music, or add `music` to the end of the command. With FFmpeg on the PC the command also saves sounds at a lower quality. The base game with three expansions and 19 mods makes a 194 MB pack (253 MB on the device) instead of 508 MB.
2. Copy `game.ownpack` to the iPad (iCloud Drive, cable or USB stick).
3. On the iPad (iPadOS 17 or newer), open the page in Safari, Share > Add to Home Screen, open it from there, choose the pack, press Play.

Touch: tap to select or press; near misses still pick the colonist. Drag to move the map, or to draw with a build tool; a single building follows above your finger until you press Place. Hold and lift for orders, hold and drag to select a group. Two fingers move and pinch the map at any time, and a two-finger tap cancels. Lists scroll with a flick. The buttons beside the map do what the keyboard does on a PC: pause, speed, group, add, draft, turn, place and cancel. Drag their grip to move them, tap it to fold them.

Leaving the app saves the colony as "Autosave-iPad".

## Status
Plays RimWorld 1.7 in desktop Chrome and in WebKit, Safari's engine, on a PC. **Not tried on a real iPad yet.**

## Build
You need Windows with Git Bash, Node 22 or newer, the .NET 10 SDK, `dotnet tool install -g ilspycmd` (its copy of Mono.Cecil is used) and your own RimWorld 1.7 for Windows.
1. Copy your RimWorld folder to `work/game`. The build only compiles against it.
2. `bash tools/build.sh`, then `node tools/serve.mjs` and open http://localhost:8791.

The test tools also need Playwright, and publishing needs Wrangler: see `tools/local.mjs` for how to point to them.

## Parts
- `player/Core`: the host (drawing, text, touch, sound, scenes, frame loop). `player/Web`: the browser version. `player/Desktop`: windowless test runner.
- `tools/build.sh` builds `work/web/wwwroot` and stops if any game file got in. `tools/serve.mjs` is the test server for this computer only.
- `tools/webkit-test.mjs` runs the game in WebKit; `tools/shader-check.mjs` lists shader pairs for a compile check.
- `work/`, `dist-private/`: private copies. Never committed, never shared.
- Page switches for tests: `?debug` shows the log, `?auto` starts at once, `?nobc` acts like a device without PC texture formats, `?stay` keeps running when hidden, `?nosw` skips offline storage.

## How memory is kept down
Sounds stay in storage until played, music streams, the asset archives are read piece by piece from storage instead of being held in memory, expansion menu backdrops are left out, huge pictures are shrunk, and the PC-only picture sheets are skipped.

## Putting the player online
An iPad installs web apps only from an HTTPS address. `publish-player.cmd --name=your-site-name` uploads the empty player to your own Cloudflare Pages account at `your-site-name.pages.dev`. The name is remembered for later updates. It stops if any game file is in the upload.
`node tools/publish.mjs --check` checks without uploading, `--local` serves it on this PC as Cloudflare would, and `tools/offline-test.mjs` then installs it, imports the pack, goes offline and starts the game.

### Your own pack on your own site
`node tools/private-pack.mjs` turns `dist-private/game.ownpack` into encrypted parts. After that `publish-player.cmd` uploads them too, asks you for a password the first time, and the player shows a "Private download" that signs in at `/download` and installs the pack directly. The key and password are Cloudflare secrets and are never in the site's files. This is a private copy for the owner of the game: do not share the password. `tools/private-test.mjs` tests it against `--local`.

## Mods
`mods.txt` lists the mods to include, by package id. Mods are read from your own folders, never changed there, and end up only in your private pack:

    node tools/prepare-mods.mjs work/game/IpadMods mods.txt "<RimWorld>/Mods" "<Steam>/steamapps/workshop/content/294100"
    node tools/make-pack.mjs "<RimWorld>" dist-private/game.ownpack - work/game/IpadMods

To take only some parts of a large mod, write a line like this. It makes a small separate mod and leaves the original alone; parts that need Harmony are skipped:

    some.mod as my.small.mod = My small mod: 1.6/Traits, Textures/Traits, -1.6/Traits/Extras

In a parts list, `-path` leaves a file or folder out, `used textures` copies only the pictures the kept files name, and `no XYZ_*` removes elements with such names. Definitions that need code which is not included are left out and listed.

`Desktop <game folder> <save folder> 200 --mods` checks the mods on the PC: it makes 400 colonists, counts the added traits, and places every added item and building.

Mods that need Harmony cannot run: Harmony rewrites compiled code in memory, which browsers do not allow. The tool names and skips them.

## Speed
On the first start the player switches off plant sway, screen shake, smooth camera jumps, edge scrolling and gravship scenes, and autosaves every 3 days with 2 files. All of it can be switched back in the game's options.
A new game suggests a 15% planet, a 175x175 map, fewer towns and landmarks, and one faction of each kind (no rough outlanders, fierce or savage tribes). All of it can be changed on the game's own screens, where maps go from 150 to 275. The tutorial keeps its own sizes.
Memory is the tightest limit on an iPad. Large temporary buffers are given back at once, browser memory grows in small steps, and `player/Core/Leftovers.cs` empties map data that the game keeps but never reads again. A session with the suggested sizes (new game, planet view, save, load) peaks at 575 MB instead of 850 MB. `Census` in `player/Web/Census.cs` lists what is held in memory.

Stress test: a colony with a 50x50 base, 143 people and animals, a raid and fires ran without errors at 553 MB. Eight loads in a row grew memory from 575 to 647 MB. In one of three runs of several minutes at top speed the WebKit test page crashed; browser memory was level in the other two and the cause is not known. `player/Web/Stress.cs` holds these tests.

It draws 60 pictures a second while you touch, 30 while you watch and 15 while paused. `tools/bench.mjs` compares runtime settings on the same map; `tools/webkit-drive.mjs` lets you play in Safari's engine from a script.

## Known limits
- No Steam (it cannot exist on an iPad): no Workshop or achievements. The game treats this as "Steam not running".
- Post effects, sound filters and videos are not supported. Royalty, Ideology and Odyssey start, play, save and load in Safari's engine; with those and 19 mods, memory is about 430 MB at the menu, 630 MB on a new map and 660 MB after a load. Biotech and Anomaly are untested.
- Older iPads (before iPadOS 18.4) may not be able to decode the game's sounds and then play silently.

## Licence
MIT, see `LICENSE`. It covers the code in this repository only, not RimWorld, its files or any mod.
