using System.Diagnostics;
using RimWorld.Planet;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityStubs;
using Verse;
using Waylith;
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
    double last;
    public GameHost(string gameDir, string saveDir, string[] args)
    {
        Directory.CreateDirectory(saveDir);
        AudioBackend.Current = new QuietAudio();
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
        unity.World.RegisterExecutionOrder(typeof(CameraDriver), -103);
        unity.World.RegisterExecutionOrder(typeof(WorldCameraDriver), -103);
        unity.World.RegisterExecutionOrder(typeof(Root_Entry), -50);
        unity.World.RegisterExecutionOrder(typeof(Root_Play), -20);
        Scenes.Register(unity.World);
    }
    public void Frame()
    {
        double now = clock.Elapsed.TotalSeconds; float dt = (float)Math.Min(now - last, 0.25); last = now;
        EndOfFrame.Run(); FrameStart.Run();
        unity.BeginFrame(dt, (float)now);
        unity.Update(dt, (float)now);
    }
}
