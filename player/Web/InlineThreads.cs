using System.Reflection;
namespace Player;
/// A page has one thread. Work the game starts on a thread runs at once; endless background workers are left out,
/// because the engine's callers finish that work themselves when they wait for it.
static class InlineThreads
{
    static readonly string[] Endless = ["WaylithJob", "AssetPrefetch", "TextureCacheWriter", "CacheFileWriter"];
    static readonly HashSet<string> seen = [];
    public static bool Trace; static int steps; static string? lastStep;
    public static void Install()
    {
        Environment.SetEnvironmentVariable("WAYLITH_NO_ASSET_PREFETCH", "1");
        var hook = typeof(Thread).GetField("PlayerStart", BindingFlags.Static | BindingFlags.Public) ?? throw new InvalidOperationException("The .NET library in this build is not the adjusted one.");
        int spins = 0;
        typeof(Thread).GetField("PlayerSpin")!.SetValue(null, (Action)(() => { if (++spins is 1 or 200 or 5000 or 100000) Console.WriteLine($"[waiting x{spins}] {string.Join("\n", Environment.StackTrace.Split('\n').Skip(2).Take(12))}"); }));
        if (Trace) typeof(Thread).GetField("PlayerStep")!.SetValue(null, (Action)(() =>
        {
            var where = string.Join(" < ", Environment.StackTrace.Split('\n').Select(l => l.Trim().Replace("at ", "").Split('(')[0]).Where(l => (l.StartsWith("Verse") || l.StartsWith("RimWorld")) && !l.Contains("Profiler")).Take(5));
            if (where != lastStep) Console.WriteLine($"[step] {++steps} {lastStep = where}");
        }));
        var helper = typeof(Thread).GetField("_startHelper", BindingFlags.Instance | BindingFlags.NonPublic)!;
        hook.SetValue(null, (Action<Thread>)(t =>
        {
            var h = helper.GetValue(t)!; var f = BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public;
            var start = (Delegate)h.GetType().GetField("_start", f)!.GetValue(h)!; object? arg = h.GetType().GetField("_startArg", f)?.GetValue(h);
            string who = $"{t.Name ?? "(no name)"}: {start.Method.DeclaringType?.FullName}.{start.Method.Name}"; bool run = !Endless.Any(n => t.Name?.StartsWith(n) == true);
            if (seen.Add(who)) Console.WriteLine($"[thread {(run ? "inline" : "left out")}] {who}");
            if (!run) return;
            if (start is ThreadStart s) s(); else ((ParameterizedThreadStart)start)(arg);
        }));
    }
}
