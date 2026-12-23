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
    if (args.Contains("--play")) PlayTest(host, sw);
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
