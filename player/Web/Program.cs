using System.Diagnostics; using System.Globalization; using System.Runtime.CompilerServices; using System.Runtime.InteropServices.JavaScript; using System.Runtime.Loader;
namespace Player;
public static partial class Program
{
    static GameHost? host;
    static readonly Stopwatch clock = Stopwatch.StartNew();
    public static void Main() { }
    [JSExport] internal static void Put(string path, byte[] data) { Directory.CreateDirectory(Path.GetDirectoryName(path)!); File.WriteAllBytes(path, data); }
    [JSExport] internal static void Boot(string game, string save)
    {
        CultureInfo.CurrentCulture = CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture;
        AssemblyLoadContext.Default.Resolving += (c, n) => { var p = Path.Combine(game, n.Name + ".dll"); if (File.Exists(p)) return c.LoadFromAssemblyPath(p); Console.WriteLine($"[missing assembly] {n.Name}"); return null; };
        var seen = new HashSet<string>(); bool inside = false;
        AppDomain.CurrentDomain.FirstChanceException += (_, e) => { if (inside) return; inside = true; try { var x = e.Exception; var t = x.GetType().Name + ": " + x.Message + "\n" + string.Join("\n", (string.IsNullOrEmpty(x.StackTrace) ? string.Join("\n", Environment.StackTrace.Split((char)10).Skip(4)) : x.StackTrace).Split('\n').Take(5)); if (x is not DirectoryNotFoundException && seen.Count < 60 && seen.Add(t)) Console.WriteLine("[first] " + t); } catch { } finally { inside = false; } };
        InlineThreads.Install(); Archives.Install(Path.Combine(game, "Waylith.dll")); Gpu.Device = new WebGpu();
        Start(game, save);
    }
    [JSExport] internal static string Clean(string step) { var t = clock.ElapsedMilliseconds; GC.Collect(); GC.WaitForPendingFinalizers(); return $"clean after {step}: ok, {GC.GetTotalMemory(false) / 1048576} MB, {clock.ElapsedMilliseconds - t} ms"; }
    [JSExport] internal static string Init(string type)
    {
        var a = AssemblyLoadContext.Default.Assemblies.Select(x => x.GetType(type)).FirstOrDefault(x => x != null);
        if (a == null) return type + ": not found";
        try { RuntimeHelpers.RunClassConstructor(a.TypeHandle); return type + ": ok"; } catch (Exception e) { return type + ": " + e; }
    }
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static void QuickStart(int seed) =>
        Verse.LongEventHandler.QueueLongEvent(() => { if (seed != 0) Verse.Rand.PushState(seed); Verse.Root_Play.SetupForQuickTestPlay(); RimWorld.PageUtility.InitGameStart(); }, "GeneratingMap", true, e => Console.WriteLine("START FAILED " + e));
    /// For tests: rebuilds every section of the map, or stops the clock so that two pictures can be compared.
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static string Rebuild(bool all) { Verse.Find.TickManager.CurTimeSpeed = Verse.TimeSpeed.Paused; if (all) Verse.Find.CurrentMap.mapDrawer.WholeMapChanged(ulong.MaxValue); return Leftovers.Emptied + " pieces emptied so far"; }
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static void LoadSave(string name) => Verse.GameDataSaveLoader.LoadGame(name);
    /// For tests: a new game with the sizes the player suggests. The game's own quick start uses a planet and a map that are larger.
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static void SmallStart(int seed) =>
        Verse.LongEventHandler.QueueLongEvent(() =>
        {
            if (seed != 0) Verse.Rand.PushState(seed); Verse.Current.ProgramState = Verse.ProgramState.Entry; Verse.Game.ClearCaches(); var g = Verse.Current.Game = new Verse.Game(); g.InitData = new Verse.GameInitData(); g.Scenario = RimWorld.ScenarioDefOf.Crashlanded.scenario; Verse.Find.Scenario.PreConfigure();
            g.storyteller = new RimWorld.Storyteller(RimWorld.StorytellerDefOf.Cassandra, RimWorld.DifficultyDefOf.Rough); g.World = RimWorld.Planet.WorldGenerator.GenerateWorld(.15f, "test" + seed, RimWorld.Planet.OverallRainfall.Normal, RimWorld.Planet.OverallTemperature.Normal, RimWorld.Planet.OverallPopulation.Little, RimWorld.Planet.LandmarkDensity.SlightlyMoreSparse, GameHost.FewFactions());
            Verse.Find.GameInitData.ChooseRandomStartingTile(); Verse.Find.GameInitData.mapSize = 175; Verse.Find.Scenario.PostIdeoChosen(); RimWorld.PageUtility.InitGameStart();
        }, "GeneratingMap", true, e => Console.WriteLine("START FAILED " + e));
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static string Ticks(int n)
    {
        var map = Verse.Find.CurrentMap; if (map == null) return "no map yet; " + Status(); var tm = Verse.Find.TickManager; var t = Stopwatch.StartNew(); double worst = 0;
        for (int i = 0; i < n; i++) { double a = t.Elapsed.TotalMilliseconds; tm.DoSingleTick(); worst = Math.Max(worst, t.Elapsed.TotalMilliseconds - a); }
        return $"{n} ticks, {t.Elapsed.TotalMilliseconds / n:F2} ms each, worst {worst:F0} ms; game tick {tm.TicksGame}; map {map.Size}; colonists {map.mapPawns.FreeColonistsSpawnedCount} [{string.Join(", ", map.mapPawns.FreeColonistsSpawned.Select(p => p.CurJob?.def.defName))}]; things {map.listerThings.AllThings.Count}; {Status()}";
    }
    /// 0 something moves on the screen besides the map, 1 a map that runs, 2 a paused map.
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static int Calm() => Verse.Current.ProgramState != Verse.ProgramState.Playing || Verse.LongEventHandler.AnyEventNowOrWaiting ? 0 : Verse.Find.TickManager.Paused ? 2 : 1;
    /// Timings for comparing settings: the middle and the slowest of many short runs.
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static string Bench(int runs, int ticks)
    {
        var tm = Verse.Find.TickManager; var l = new List<double>(); int g0 = GC.CollectionCount(0), g1 = GC.CollectionCount(1); double worst = 0;
        for (int r = 0; r < runs; r++) { var t = Stopwatch.StartNew(); double before = 0; for (int i = 0; i < ticks; i++) { tm.DoSingleTick(); double now = t.Elapsed.TotalMilliseconds; worst = Math.Max(worst, now - before); before = now; } l.Add(t.Elapsed.TotalMilliseconds / ticks); }
        l.Sort(); return $"tick best {l[0]:F2} middle {l[l.Count / 2]:F2} ms, slowest single {worst:F0} ms, collections {GC.CollectionCount(0) - g0}/{GC.CollectionCount(1) - g1}, things {Verse.Find.CurrentMap.listerThings.AllThings.Count}";
    }
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static byte[] Font(int i) => Gui.FontFile(host!.DataPath, i == 0 ? "Calibri_tiny.TTF" : "Arial_medium.ttf");
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static void Resize(int w, int h, double scale) => host!.Resize(w, h, (float)scale);
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static void Input(int kind, double x, double y, double a, double b) => Touch.Add(kind, (float)x, (float)y, (float)a, (float)b);
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static int Hand() => Touch.State();
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static int Wants() => GameHost.Quitting ? 2 : Gui.WantsText ? 1 : 0;
    static int savedAt = -9999;
    /// Saves when the app goes to the background, because iPadOS may close it at any time after that.
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static string SaveNow()
    {
        if (Verse.Current.ProgramState != Verse.ProgramState.Playing || Verse.LongEventHandler.AnyEventNowOrWaiting || Verse.GameDataSaveLoader.SavingIsTemporarilyDisabled) return "nothing to save";
        int now = Verse.Find.TickManager.TicksGame; if (now == savedAt) return "already saved"; var t = Stopwatch.StartNew(); var info = Verse.Current.Game.Info; Verse.GameDataSaveLoader.SaveGame(info.permadeathMode ? info.permadeathModeUniqueName : "Autosave-iPad"); savedAt = now; return $"saved in {t.ElapsedMilliseconds} ms";
    }
    /// For tests: where the camera is, what is selected and which tool is in the hand; and picks a building to place.
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static string Look()
    {
        var m = Verse.Find.CurrentMap; if (m == null) return "no map"; var c = Verse.Find.CameraDriver; var sel = Verse.Find.Selector; var tool = Verse.Find.DesignatorManager.SelectedDesignator; var s = Verse.Prefs.UIScale; string At(Verse.IntVec3 q) { var v = Verse.UI.MapToUIPosition(q.ToVector3Shifted()); return $"{v.x:F0},{v.y:F0}"; }
        return $"camera {c.MapPosition.x},{c.MapPosition.z} cell {Verse.UI.CurUICellSize():F1} | selected {string.Join("+", sel.SelectedObjects.Select(o => (o as Verse.Thing)?.LabelShort ?? o.GetType().Name))} | drafted {sel.SelectedPawns.Count(p => p.Drafted)} | tool {tool?.Label ?? "none"} | {Verse.Find.TickManager.CurTimeSpeed} | menu {Verse.Find.WindowStack.FloatMenu?.GetType().Name ?? "none"} | windows {string.Join(",", Verse.Find.WindowStack.Windows.Select(w => w.GetType().Name))} | blueprints {string.Join(";", m.listerThings.ThingsInGroup(Verse.ThingRequestGroup.Blueprint).Select(t => t.def.entityDefToBuild.label + "@" + At(t.Position) + t.Rotation.ToStringHuman()))} | people {string.Join(";", m.mapPawns.FreeColonistsSpawned.Select(p => p.LabelShort + "@" + At(p.Position)))} | hand {Touch.State()} scale {s:F2}";
    }
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static void Pick(string def) => Verse.Find.DesignatorManager.Select(def == "" ? new RimWorld.Designator_ZoneAddStockpile_Resources() : new RimWorld.Designator_Build(Verse.DefDatabase<Verse.ThingDef>.GetNamed(def)));
    [JSExport] internal static void Trace() => InlineThreads.Trace = true;
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static void Verbose() => Verse.Prefs.LogVerbose = true;
    [JSExport] internal static void LoadOnly(string path) { var a = System.Reflection.Assembly.LoadFrom(path); Console.WriteLine(a.GetTypes().Length + " types"); }
    [MethodImpl(MethodImplOptions.NoInlining)] static void Start(string game, string save) { GameHost.Speaker = new WebSpeaker(); host = new GameHost(game, save, []); UnityEngine.Application.logMessageReceivedThreaded += (m, s, t) => Console.WriteLine($"[{t}] {m[..Math.Min(Verse.Prefs.IsInitialized && Verse.Prefs.LogVerbose ? 30000 : 600, m.Length)]}"); }
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static void Frame() => host!.Frame();
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static string Status() =>
        $"loaded={Verse.PlayDataLoader.Loaded} busy={Verse.LongEventHandler.AnyEventNowOrWaiting} state={Verse.Current.ProgramState} managed={GC.GetTotalMemory(false) / 1048576}MB t={clock.ElapsedMilliseconds}";
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static string Problems() =>
        string.Join("\n", Verse.Log.Messages.Where(m => m.type != Verse.LogMessageType.Message).Take(30).Select(m => $"[{m.type} x{m.repeats}] {m.text[..Math.Min(700, m.text.Length)]}"));
}
