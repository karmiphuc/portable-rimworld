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
        Directory.CreateDirectory(saveDir);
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
        if (Gpu.Device != null) Atlases.Skip();
        Scenes.Register(unity.World); UnityEngine.Application.quitting += () => Quitting = booted;
        // While starting, the game asks to quit if the Windows Steam library cannot be loaded, which is never possible here. That request is not followed:
        // Steam stays "not available", exactly as when the game is started on a PC without Steam running, which the game allows.
    }
    float Scale = 1;
    public void Resize(int width, int height, float scale) { Scale = scale; if (booted) Prefs.UIScale = scale; unity.ConfigureScreen(width, height); unity.ConfigureScreenWindow(width, height); }
    public void Frame()
    {
        double now = clock.Elapsed.TotalSeconds; float dt = (float)Math.Min(now - last, 0.25); last = now;
        MeshDrawSubmission.ClearFrameSubmissions();
        EndOfFrame.Run(); FrameStart.Run(); Touch.Feed();
        unity.BeginFrame(dt, (float)now);
        if (booted) Touch.DropTips();
        Gui?.SendInput();
        unity.Update(dt, (float)now);
        if (!booted && PlayDataLoader.Loaded && !LongEventHandler.AnyEventNowOrWaiting) { booted = true; string noSteam = "SteamClientMissing".Translate(); foreach (var d in Find.WindowStack.Windows.OfType<Dialog_MessageBox>().Where(d => (string)d.text == noSteam).ToList()) d.Close(false); if (Gpu.Device != null) Atlases.Drop(); unity.Core.App.FireBootCompleted(); Prefs.EdgeScreenScroll = false; Prefs.UIScale = Scale; UI.ApplyUIScale(); }
        AudioListener.SyncToBackend(); AudioBackend.Current?.Update();
        if (Gui != null) { Textures.Collect(); bool scene = false; try { scene = meshes!.Frame(Screen.width, Screen.height); } catch (Exception e) { Console.WriteLine("[map] " + e); } Gpu.To(0, Color.black); if (scene) { Meshes.Show(Screen.width, Screen.height); Gui.Seal(); } Gui.Draw(); Gpu.Flush(); }
        UnityEngine.InputSystem.InputSystem.BeginFrame();
    }
}
