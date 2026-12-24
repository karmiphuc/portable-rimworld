using System.Diagnostics;
using RimWorld.Planet;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityStubs;
using Verse;
using Waylith;
using Waylith.Rendering;
using Waylith.Assets;
using Waylith.Audio;
using Waylith.Runtime;
using Waylith.CLI;
using Waylith.UnityCompat;
namespace Player;
/// Starts the imported game and advances it one frame at a time. The game's files are loaded as they are.
public sealed class GameHost
{
    sealed class Switches(string[] args) : ICommandLine { public string[] Args => args; }
    readonly UnityRuntime unity;
    readonly Stopwatch clock = Stopwatch.StartNew();
    double last; bool booted;
    public static ISpeaker? Speaker;
    public static bool Quitting;
    public readonly Gui? Gui; readonly Meshes? meshes;
    public string DataPath => unity.App.DataPath;
    public GameHost(string gameDir, string saveDir, string[] args)
    {
        GameLog.Start(); OldNames(); GpuTextureService.TextureCacheWrites = false; // the picture cache writes on a second thread, which does not exist in a browser
        NoWindow();
        Directory.CreateDirectory(saveDir); PackMods(gameDir, saveDir);
        AudioBackend.Current = Speaker is { } sp ? new Sound(sp) : new QuietAudio();
        AudioBackend.Current.Initialize(true);
        var core = new WaylithRuntime();
        unity = new UnityRuntime(core);
        unity.App.IsEditor = false;
        unity.App.ProductName = "RimWorld by Ludeon Studios"; // the game derives its save layout from this
        unity.App.Version = File.ReadAllText(Path.Combine(gameDir, "Version.txt")).Trim();
        unity.ConfigurePaths(Path.Combine(gameDir, "RimWorld_Data"), saveDir, Path.GetTempPath(), saveDir, saveDir);
        unity.ConfigureScreen(1366, 1024);
        unity.ConfigureScreenWindow(1366, 1024);
        if (AssetPackBoot.Open(unity.App.DataPath, new Switches(args), Path.Combine(gameDir, "Assets.zip")) is null)
            throw new InvalidOperationException("Assets.zip could not be read from the imported files.");
        if (Gpu.Device != null) UnityStubs.Gui.GuiBackend.Current = Gui = new Gui(unity.App.DataPath);
        if (Gpu.Device != null) meshes = new Meshes();
        unity.World.RegisterExecutionOrder(typeof(CameraDriver), -103);
        unity.World.RegisterExecutionOrder(typeof(WorldCameraDriver), -103);
        unity.World.RegisterExecutionOrder(typeof(Root_Entry), -50);
        unity.World.RegisterExecutionOrder(typeof(Root_Play), -20);
        if (Gpu.Device != null) { Atlases.Skip(); Leftovers.Watch(); }
        MapSizes();
        Scenes.Register(unity.World); UnityEngine.Application.quitting += () => Quitting = booted;
        // While starting, the game asks to quit if the Windows Steam library cannot be loaded, which is never possible here. That request is not followed:
        // Steam stays "not available", exactly as when the game is started on a PC without Steam running, which the game allows.
    }
    object? page, setup; static readonly System.Reflection.FieldInfo? coverage = typeof(RimWorld.Page_CreateWorldParams).GetField("planetCoverage", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance);
    object? menu;
    /// The main menu says each time it opens that Steam is not running. That is always so here, so its "Ignore" is chosen each time.
    void Ignore()
    {
        if (UIMenuBackgroundManager.background is RimWorld.UI_BackgroundMain { overrideBGImage: not null } b) b.overrideBGImage = null; // the planet is the only backdrop that is copied
        if (LongEventHandler.AnyEventNowOrWaiting || Find.UIRoot is not { } root || root == menu) return; menu = root; string text = "SteamClientMissing".Translate();
        foreach (var d in Find.WindowStack.Windows.OfType<Dialog_MessageBox>().Where(d => (string)d.text == text).ToList()) d.Close(false);
    }
    /// Suggests a smaller world for a new game: planet, map, number of factions, towns and landmarks. All are only the first choice on the game's own screens, where two smaller maps are offered too.
    void SmallWorld()
    {
        if (LongEventHandler.AnyEventNowOrWaiting || RimWorld.TutorSystem.TutorialMode) return; // the tutorial needs a forest that a small planet may not have
        if (Find.GameInitData is { } g && g != setup) { setup = g; if (g.mapSize == 250) g.mapSize = 175; }
        if (Find.WindowStack?.WindowOfType<RimWorld.Page_CreateWorldParams>() is { } p && p != page) { page = p; coverage?.SetValue(p, 0.15f); Fewer(p); }
    }
    static readonly string[] twins = ["OutlanderRough", "TribeRough", "TribeSavage"]; // each has a near twin that stays: one outlander union, one tribe, pirates, and everyone the story or an expansion needs
    const System.Reflection.BindingFlags own = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance;
    internal static List<RimWorld.FactionDef> FewFactions() => RimWorld.FactionGenerator.ConfigurableFactions.Where(d => d.startingCountAtWorldCreation > 0 && !twins.Contains(d.defName)).ToList();
    static void Fewer(RimWorld.Page_CreateWorldParams p)
    {
        var t = typeof(RimWorld.Page_CreateWorldParams); foreach (var n in new[] { "factions", "initialFactions" }) if (t.GetField(n, own)?.GetValue(p) is List<RimWorld.FactionDef> f) f.RemoveAll(d => twins.Contains(d.defName));
        t.GetField("population", own)?.SetValue(p, RimWorld.Planet.OverallPopulation.Little); t.GetField("landmarkDensity", own)?.SetValue(p, RimWorld.Planet.LandmarkDensity.SlightlyMoreSparse);
    }
    /// The game's list of map sizes starts at 200. It is fixed in the game, so the two largest, too heavy for a tablet, make room for two smaller ones.
    static void MapSizes() { var s = RimWorld.Dialog_AdvancedGameConfig.MapSizes; if (s.AsSpan().SequenceEqual([200, 225, 250, 275, 300, 325])) new[] { 150, 175, 200, 225, 250, 275 }.CopyTo(s, 0); }
    static readonly string[] known = ["[Steamworks.NET]", "Verse.ProfilerUI.ProfilerBootStart", "DllNotFoundException: libc", "HeroArt/MenuBG_", "] Patch operation Verse.", "Could not resolve cross-reference to "];
    /// A few parts of the PC game cannot exist here: Steam, a profiler, a Windows memory call, and the menu backdrops of expansions, which are not copied. Mod patches made for another mod that is not here say so too.
    /// The game opens its log window for them. It is closed again only if there is nothing else in it.
    static void KnownLines()
    {
        if (Log.Messages.Any(m => m.type == LogMessageType.Error && !known.Any(m.text.Contains))) return;
        LudeonTK.EditWindow_Log.wantsToOpen = false; Find.WindowStack.TryRemove(typeof(LudeonTK.EditWindow_Log), false); Log.Clear();
    }
    /// Leaves out decoration that costs time on every frame or tick, once, on the first start. Everything can be switched back on in the game's options.
    void Lean()
    {
        string mark = Path.Combine(unity.App.PersistentDataPath, "Config", "Lean.txt"); if (File.Exists(mark)) return;
        Prefs.PlantWindSway = false; Prefs.ScreenShakeIntensity = 0; Prefs.SmoothCameraJumps = false; Prefs.GravshipCutscenes = false; Prefs.CustomCursorEnabled = false;
        Prefs.EdgeScreenScroll = false; // a finger near the edge would move the map
        Prefs.AutosaveIntervalDays = 3; Prefs.AutosavesCount = 2; // leaving the app saves as well
        Prefs.Save(); Directory.CreateDirectory(Path.GetDirectoryName(mark)!); File.WriteAllText(mark, "1");
    }
    /// The game asks the engine's window object whether there is a window, every half second. There is none here, so it gets one that says so.
    static void NoWindow()
    {
        var t = typeof(EngineApplication); var app = System.Runtime.CompilerServices.RuntimeHelpers.GetUninitializedObject(t); GC.SuppressFinalize(app); const System.Reflection.BindingFlags all = (System.Reflection.BindingFlags)60;
        t.GetField("<Headless>k__BackingField", all)?.SetValue(app, true); t.GetField("<Instance>k__BackingField", all)!.SetValue(null, app);
        if (!EngineApplication.Instance!.Headless) throw new InvalidOperationException("The engine's window object has changed in this version of the game.");
    }
    /// Mods built for earlier versions ask for Unity's library names. The game's own UnityStubs.dll holds the same types.
    static void OldNames() => AppDomain.CurrentDomain.AssemblyResolve += static (_, e) => e.Name.StartsWith("UnityEngine", StringComparison.Ordinal) ? typeof(UnityEngine.GameObject).Assembly : null;
    /// Switches on the mods that came with the pack, once for each new list, so later choices in the game's own mod screen are kept.
    static void PackMods(string gameDir, string saveDir)
    {
        string list = Path.Combine(gameDir, "Mods", "active.txt"), config = Path.Combine(saveDir, "Config"), seen = Path.Combine(config, "PackMods.txt"); string wanted = File.Exists(list) ? File.ReadAllText(list).Trim() : "";
        if (wanted == (File.Exists(seen) ? File.ReadAllText(seen) : "")) return;
        string[] order = ["core", "royalty", "ideology", "biotech", "anomaly", "odyssey"]; var have = Directory.GetDirectories(Path.Combine(gameDir, "Data")).Select(d => Path.GetFileName(d).ToLowerInvariant()).ToHashSet();
        var own = order.Where(have.Contains).Select(n => n == "core" ? "ludeon.rimworld" : "ludeon.rimworld." + n).ToList(); string Li(IEnumerable<string> ids) => string.Concat(ids.Select(i => $"<li>{System.Security.SecurityElement.Escape(i)}</li>"));
        Directory.CreateDirectory(config); File.WriteAllText(Path.Combine(config, "ModsConfig.xml"), $"<?xml version=\"1.0\" encoding=\"utf-8\"?><ModsConfigData><version>{File.ReadAllText(Path.Combine(gameDir, "Version.txt")).Trim()}</version><activeMods>{Li(own.Concat(wanted.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)))}</activeMods><knownExpansions>{Li(own.Skip(1))}</knownExpansions></ModsConfigData>");
        File.WriteAllText(seen, wanted);
    }
    float Scale = 1;
    public void Resize(int width, int height, float scale) { Scale = scale; if (booted) Prefs.UIScale = scale; unity.ConfigureScreen(width, height); unity.ConfigureScreenWindow(width, height); }
    public void Frame()
    {
        double now = clock.Elapsed.TotalSeconds; float dt = (float)Math.Min(now - last, 0.25); last = now;
        MeshDrawSubmission.ClearFrameSubmissions();
        EndOfFrame.Run(); FrameStart.Run(); Touch.Feed();
        unity.BeginFrame(dt, (float)now);
        if (booted) { Touch.DropTips(); if (Current.ProgramState == ProgramState.Entry) { Ignore(); SmallWorld(); } }
        Gui?.SendInput();
        unity.Update(dt, (float)now);
        if (!booted && PlayDataLoader.Loaded && !LongEventHandler.AnyEventNowOrWaiting) { booted = true; Lean(); KnownLines(); if (Gpu.Device != null) Atlases.Drop(); unity.Core.App.FireBootCompleted(); Prefs.EdgeScreenScroll = false; Prefs.UIScale = Scale; UI.ApplyUIScale(); }
        AudioListener.SyncToBackend(); AudioBackend.Current?.Update();
        if (Gui != null) { Textures.Collect(); bool scene = false; try { scene = meshes!.Frame(Screen.width, Screen.height); } catch (Exception e) { Console.WriteLine("[map] " + e); } Gpu.To(0, Color.black); if (scene) { Meshes.Show(Screen.width, Screen.height); Gui.Seal(); } Gui.Draw(); Gpu.Flush(); }
        Leftovers.Step();
        UnityEngine.InputSystem.InputSystem.BeginFrame();
    }
}
