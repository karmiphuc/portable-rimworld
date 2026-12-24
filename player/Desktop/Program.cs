using System.Diagnostics; using System.Globalization; using System.Reflection; using System.Runtime.CompilerServices; using System.Runtime.Loader;
// Checks the imported game on standard .NET, without a window: Desktop <gameDir> <saveDir> [frames]
string game = Path.GetFullPath(args[0]), save = Path.GetFullPath(args[1]); int frames = args.Length > 2 ? int.Parse(args[2]) : 600;
CultureInfo.CurrentCulture = CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture;
AssemblyLoadContext.Default.Resolving += (c, n) => { var p = Path.Combine(game, n.Name + ".dll"); if (!File.Exists(p)) { Console.WriteLine($"[missing assembly] {n}"); return null; } return c.LoadFromAssemblyPath(p); };
Run();
[MethodImpl(MethodImplOptions.NoInlining)] void Run()
{
    UnityEngine.Application.logMessageReceivedThreaded += (m, s, t) => Console.WriteLine($"[{t}] {m.Split('\n')[0]}" + (t is UnityEngine.LogType.Error or UnityEngine.LogType.Exception ? "\n    " + string.Join("\n    ", m.Split('\n').Skip(1).Concat(s.Split('\n')).Take(12)) : ""));
    var sw = Stopwatch.StartNew(); var host = new Player.GameHost(game, save, []);
    Console.WriteLine($"host ready {sw.ElapsedMilliseconds} ms"); bool loaded = false;
    for (int i = 0; i < frames; i++)
    {
        host.Frame();
        if (!loaded && Verse.PlayDataLoader.Loaded && !Verse.LongEventHandler.AnyEventNowOrWaiting) { loaded = true; Console.WriteLine($"MENU READY frame {i}, {sw.ElapsedMilliseconds} ms, defs: {Verse.DefDatabase<Verse.ThingDef>.DefCount} things, managed {GC.GetTotalMemory(true) / 1048576} MB, working set {Environment.WorkingSet / 1048576} MB"); }
        Thread.Sleep(16);
    }
    Console.WriteLine($"done, loaded={loaded}");
    Dump();
    if (args.Contains("--play") || args.Contains("--mods")) PlayTest(host, sw); if (args.Contains("--mods")) ModTest(host);
}

[MethodImpl(MethodImplOptions.NoInlining)] void Dump()
{
    foreach (var g in Verse.Log.Messages.GroupBy(m => m.type)) Console.WriteLine($"game log {g.Key}: {g.Count()}");
    foreach (var m in Verse.Log.Messages.Where(m => m.type != Verse.LogMessageType.Message).Take(25)) Console.WriteLine($"  [{m.type} x{m.repeats}] {m.text[..Math.Min(400, m.text.Length)]}");
}
[MethodImpl(MethodImplOptions.NoInlining)] void PlayTest(Player.GameHost host, Stopwatch sw)
{
    Verse.Log.Clear(); long t0 = sw.ElapsedMilliseconds;
    Verse.LongEventHandler.QueueLongEvent(() => { Verse.Root_Play.SetupForQuickTestPlay(); RimWorld.PageUtility.InitGameStart(); }, "GeneratingMap", true, e => Console.WriteLine("START FAILED " + e));
    int f = 0; while (f++ < 20000 && !(Verse.Current.ProgramState == Verse.ProgramState.Playing && Verse.Find.CurrentMap != null && !Verse.LongEventHandler.AnyEventNowOrWaiting)) { host.Frame(); Thread.Sleep(10); if (sw.ElapsedMilliseconds - t0 > 200000) break; }
    var map = Verse.Find.CurrentMap; Console.WriteLine($"state {Verse.Current.ProgramState}, map {map?.Size}, {sw.ElapsedMilliseconds - t0} ms"); if (map == null) { Dump(); return; }
    var tm = Verse.Find.TickManager; int start = tm.TicksGame; var t = Stopwatch.StartNew();
    for (int i = 0; i < 6000; i++) tm.DoSingleTick();
    Console.WriteLine($"{tm.TicksGame - start} ticks in {t.ElapsedMilliseconds} ms = {t.Elapsed.TotalMilliseconds / 6000:F3} ms/tick; colonists {map.mapPawns.FreeColonistsSpawnedCount}, things {map.listerThings.AllThings.Count}, managed {GC.GetTotalMemory(true) / 1048576} MB, working set {Environment.WorkingSet / 1048576} MB");
    foreach (var p in map.mapPawns.FreeColonistsSpawned) Console.WriteLine($"  colonist at {p.Position} doing {p.CurJob?.def.defName}");
    Dump();
}
// Makes 400 colonists and counts the traits that mods add, then puts one of every item, building, plant and floor from mods on the map and lets the game run.
[MethodImpl(MethodImplOptions.NoInlining)] void ModTest(Player.GameHost host)
{
    Verse.Log.Clear(); var map = Verse.Find.CurrentMap; if (map == null) return; Console.WriteLine("active: " + string.Join(", ", Verse.LoadedModManager.RunningModsListForReading.Select(m => m.Name)));
    var tally = new Dictionary<string, int>(); int all = 0;
    for (int i = 0; i < 400; i++) { var p = Verse.PawnGenerator.GeneratePawn(RimWorld.PawnKindDefOf.Colonist, RimWorld.Faction.OfPlayer); foreach (var t in p.story.traits.allTraits) { all++; if (t.def.modContentPack is { IsCoreMod: false } m) { var k = m.Name + ": " + t.Label; tally[k] = tally.GetValueOrDefault(k) + 1; _ = t.TipString(p); } } if (i >= 20) p.Destroy(); else Verse.GenSpawn.Spawn(p, map.Center + new Verse.IntVec3(i, 0, 0), map); }
    foreach (var g in tally.GroupBy(k => k.Key.Split(": ")[0])) Console.WriteLine($"TRAITS {g.Key}: {g.Count()} kinds, {g.Sum(x => x.Value)} of {all} traits | " + string.Join(", ", g.Select(x => x.Key.Split(": ")[1]).Order()));
    var known = Verse.DefDatabase<RimWorld.TraitDef>.AllDefs.Where(d => d.modContentPack is { IsCoreMod: false }); Console.WriteLine($"trait defs from mods: {known.Count()}");
    int made = 0, x0 = 12, z0 = 12, failed = 0; var gotFrom = new Dictionary<string, int>();
    foreach (var d in Verse.DefDatabase<Verse.ThingDef>.AllDefs.Where(d => d.modContentPack is { IsCoreMod: false } && d.category is Verse.ThingCategory.Item or Verse.ThingCategory.Building && !d.IsBlueprint && !d.IsCorpse && !typeof(RimWorld.MinifiedThing).IsAssignableFrom(d.thingClass) && !d.IsFrame && !d.isUnfinishedThing).ToList())
        try { var th = Verse.ThingMaker.MakeThing(d, d.MadeFromStuff ? RimWorld.GenStuff.DefaultStuffFor(d) : null); if (d.CanHaveFaction) th.SetFactionDirect(RimWorld.Faction.OfPlayer); var at = new Verse.IntVec3(x0, 0, z0); foreach (var c in Verse.GenAdj.OccupiedRect(at, Verse.Rot4.North, d.size).ExpandedBy(1)) if (c.GetRoof(map) != null) map.roofGrid.SetRoof(c, null); Verse.GenSpawn.Spawn(th, at, map, Verse.WipeMode.Vanish); Verse.Find.Selector.ClearSelection(); Verse.Find.Selector.Select(th, false, false); _ = th.LabelCap; _ = th.GetInspectString(); _ = th.GetGizmos().Count(); _ = d.graphic?.MatSingle; _ = d.uiIcon; made++; gotFrom[d.modContentPack.Name] = gotFrom.GetValueOrDefault(d.modContentPack.Name) + 1; if ((x0 += 7) > map.Size.x - 12) { x0 = 12; z0 += 7; } }
        catch (Exception e) { failed++; Console.WriteLine($"FAILED {d.defName}: {e.GetType().Name} {e.Message} " + string.Join(" < ", (e.StackTrace ?? "").Split((char)10).Take(4).Select(l => l.Trim()))); }
    Console.WriteLine($"things made {made}, failed {failed}: " + string.Join(", ", gotFrom.Select(k => $"{k.Key} {k.Value}")));
    var tm = Verse.Find.TickManager; var t0 = Stopwatch.StartNew(); for (int i = 0; i < 5000; i++) { tm.DoSingleTick(); if (i % 100 == 0) host.Frame(); } Console.WriteLine($"5000 ticks in {t0.ElapsedMilliseconds} ms"); Dump();
}
static class Roofs { public static Verse.RoofDef GetRoof(this Verse.IntVec3 c, Verse.Map m) => m.roofGrid.RoofAt(c); }
