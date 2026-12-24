// Patches Microsoft's open-source System.Private.CoreLib (MIT) for a browser page, which has one thread:
// Thread.Start hands the thread's work to Thread.PlayerStart, when that is set. No game file is touched.
using Mono.Cecil; using Mono.Cecil.Cil;
var (src, dst) = (args[0], args[1]);
var m = ModuleDefinition.ReadModule(src);
var thread = m.GetType("System.Threading.Thread");
var actionT = m.GetType("System.Action`1"); var hookType = new GenericInstanceType(actionT); hookType.GenericArguments.Add(thread);
var hook = new FieldDefinition("PlayerStart", FieldAttributes.Public | FieldAttributes.Static, hookType); thread.Fields.Add(hook);
var invoke = new MethodReference("Invoke", m.TypeSystem.Void, hookType) { HasThis = true }; invoke.Parameters.Add(new ParameterDefinition(actionT.GenericParameters[0]));
int n = 0;
foreach (var s in thread.Methods.Where(x => (x.Name is "Start" or "UnsafeStart") && x.HasBody && !x.IsStatic))
{
    Console.WriteLine($"{s.FullName} body={s.Body.Instructions.Count}");
    if (s.Parameters.Count > 1 || s.Parameters.Any(p => p.ParameterType.MetadataType == MetadataType.Boolean)) continue;
    var il = s.Body.GetILProcessor(); var first = s.Body.Instructions[0];
    foreach (var i in new[] { il.Create(OpCodes.Ldsfld, hook), il.Create(OpCodes.Brfalse, first), il.Create(OpCodes.Ldsfld, hook), il.Create(OpCodes.Ldarg_0), il.Create(OpCodes.Callvirt, invoke), il.Create(OpCodes.Ret) }) il.InsertBefore(first, i);
    n++;
}
Console.WriteLine("fields: " + string.Join(", ", thread.Fields.Select(f => f.FieldType.Name + " " + f.Name)));
if (n == 0) throw new Exception("Thread.Start was not found; the runtime version has changed.");
// Work handed to PlayerStart has finished when Start returns, so there is nothing to wait for.
foreach (var j in thread.Methods.Where(x => x.Name == "Join" && x.HasBody && !x.IsStatic))
{
    var il = j.Body.GetILProcessor(); var first = j.Body.Instructions[0];
    var ins = new List<Instruction> { il.Create(OpCodes.Ldsfld, hook), il.Create(OpCodes.Brfalse, first) };
    if (j.ReturnType.MetadataType == MetadataType.Boolean) ins.Add(il.Create(OpCodes.Ldc_I4_1));
    ins.Add(il.Create(OpCodes.Ret)); foreach (var i in ins) il.InsertBefore(first, i);
}
// Work queued on the thread pool would only run after the caller returns, and the game blocks until it is done. Run it at once.
var wc = m.GetType("System.Threading.WaitCallback").Methods.Single(x => x.Name == "Invoke"); int pooled = 0;
foreach (var w in m.GetType("System.Threading.ThreadPool").Methods.Where(x => x.Name == "QueueUserWorkItem" && x.HasBody && !x.HasGenericParameters))
{
    var il = w.Body.GetILProcessor(); var first = w.Body.Instructions[0];
    foreach (var i in new[] { il.Create(OpCodes.Ldsfld, hook), il.Create(OpCodes.Brfalse, first), il.Create(OpCodes.Ldarg_0), w.Parameters.Count > 1 ? il.Create(OpCodes.Ldarg_1) : il.Create(OpCodes.Ldnull), il.Create(OpCodes.Callvirt, wc), il.Create(OpCodes.Ldc_I4_1), il.Create(OpCodes.Ret) }) il.InsertBefore(first, i);
    pooled++;
}
Console.WriteLine($"thread pool entry points: {pooled}"); if (pooled == 0) throw new Exception("ThreadPool.QueueUserWorkItem was not found.");
// Tell the player whenever code spins or sleeps: on one thread that usually means waiting for work nobody will do.
var act = m.GetType("System.Action"); var spin = new FieldDefinition("PlayerSpin", FieldAttributes.Public | FieldAttributes.Static, act); thread.Fields.Add(spin);
var actInvoke = act.Methods.Single(x => x.Name == "Invoke");
foreach (var w in m.GetType("System.Threading.SpinWait").Methods.Where(x => x.Name == "SpinOnce").Concat(thread.Methods.Where(x => x.Name is "Sleep" or "Yield" or "SpinWait")).Where(x => x.HasBody))
{
    var il = w.Body.GetILProcessor(); var first = w.Body.Instructions[0];
    foreach (var i in new[] { il.Create(OpCodes.Ldsfld, spin), il.Create(OpCodes.Brfalse, first), il.Create(OpCodes.Ldsfld, spin), il.Create(OpCodes.Callvirt, actInvoke) }) il.InsertBefore(first, i);
}
// Diagnosis only: tells the player when a stopwatch starts, which the game does at each labelled loading step.
var tick = new FieldDefinition("PlayerStep", FieldAttributes.Public | FieldAttributes.Static, act); thread.Fields.Add(tick);
if (m.GetType("System.Diagnostics.Stopwatch") is { } sw)
    foreach (var w in sw.Methods.Where(x => x.Name is "Start" or "StartNew" && x.HasBody))
    {
        var il = w.Body.GetILProcessor(); var first = w.Body.Instructions[0];
        foreach (var i in new[] { il.Create(OpCodes.Ldsfld, tick), il.Create(OpCodes.Brfalse, first), il.Create(OpCodes.Ldsfld, tick), il.Create(OpCodes.Callvirt, actInvoke) }) il.InsertBefore(first, i);
    }
else Console.WriteLine("no Stopwatch in this library");
// The engine knows Windows, macOS and Linux only. A browser page is closest to Linux (paths, file rules).
var os = m.GetType("System.OperatingSystem");
var isLinux = os.Methods.Single(x => x.Name == "IsLinux"); isLinux.Body.Instructions.Clear(); isLinux.Body.ExceptionHandlers.Clear();
var l = isLinux.Body.GetILProcessor(); l.Emit(OpCodes.Ldc_I4_1); l.Emit(OpCodes.Ret);
var gp = os.Methods.Single(x => x.Name == "get_Platform"); gp.Body.Instructions.Clear(); var g = gp.Body.GetILProcessor(); g.Emit(OpCodes.Ldc_I4_4); g.Emit(OpCodes.Ret); // PlatformID.Unix
var isPlat = os.Methods.Single(x => x.Name == "IsOSPlatform" && x.Parameters.Count == 1);
var eq = m.GetType("System.String").Methods.Single(x => x.Name == "Equals" && x.IsStatic && x.Parameters.Count == 3);
var q = isPlat.Body.GetILProcessor(); var f0 = isPlat.Body.Instructions[0];
foreach (var i in new[] { q.Create(OpCodes.Ldarg_0), q.Create(OpCodes.Ldstr, "LINUX"), q.Create(OpCodes.Ldc_I4_5), q.Create(OpCodes.Call, eq), q.Create(OpCodes.Brfalse, f0), q.Create(OpCodes.Ldc_I4_1), q.Create(OpCodes.Ret) }) q.InsertBefore(f0, i);
// .NET keeps returned buffers for reuse. A few files unpacked at the start left 133 MB of empty ones behind, so buffers over 1 MB are dropped instead.
var ret = m.GetType("System.Buffers.SharedArrayPool`1").Methods.Single(x => x.Name == "Return" && x.Parameters.Count == 2); { var il = ret.Body.GetILProcessor(); var first = ret.Body.Instructions[0];
    foreach (var i in new[] { il.Create(OpCodes.Ldarg_1), il.Create(OpCodes.Brfalse, first), il.Create(OpCodes.Ldarg_1), il.Create(OpCodes.Ldlen), il.Create(OpCodes.Conv_I4), il.Create(OpCodes.Ldc_I4, 1048576), il.Create(OpCodes.Ble, first), il.Create(OpCodes.Ret) }) il.InsertBefore(first, i); }
// It also rounds a request up to a power of two: a 34 MB picture took 64 MB, several times over. Since large ones are not reused, they are made to measure.
var rent = m.GetType("System.Buffers.SharedArrayPool`1").Methods.Single(x => x.Name == "Rent" && x.Parameters.Count == 1); { var il = rent.Body.GetILProcessor(); var first = rent.Body.Instructions[0];
    foreach (var i in new[] { il.Create(OpCodes.Ldarg_1), il.Create(OpCodes.Ldc_I4, 1048576), il.Create(OpCodes.Ble, first), il.Create(OpCodes.Ldarg_1), il.Create(OpCodes.Newarr, rent.DeclaringType.GenericParameters[0]), il.Create(OpCodes.Ret) }) il.InsertBefore(first, i); }
// The game's asset archives are mapped into memory whole. A browser cannot do that without copying them, so they get an address outside the memory instead, and each read of such an address is handed to the player, which fetches just that piece.
var func3 = m.GetType("System.Func`3"); var mapType = new GenericInstanceType(func3); for (int i = 0; i < 3; i++) mapType.GenericArguments.Add(m.TypeSystem.IntPtr);
var map = new FieldDefinition("PlayerMap", FieldAttributes.Public | FieldAttributes.Static, mapType); thread.Fields.Add(map);
var mapInvoke = new MethodReference("Invoke", func3.GenericParameters[2], mapType) { HasThis = true }; mapInvoke.Parameters.Add(new(func3.GenericParameters[0])); mapInvoke.Parameters.Add(new(func3.GenericParameters[1]));
var min = m.GetType("System.Math").Methods.Single(x => x.Name == "Min" && x.Parameters.Count == 2 && x.Parameters[0].ParameterType.MetadataType == MetadataType.IntPtr); { var il = min.Body.GetILProcessor(); var first = min.Body.Instructions[0];
    foreach (var i in new[] { il.Create(OpCodes.Ldarg_0), il.Create(OpCodes.Conv_U4), il.Create(OpCodes.Ldc_I4, unchecked((int)0xE0000000)), il.Create(OpCodes.Blt_Un, first), il.Create(OpCodes.Ldsfld, map), il.Create(OpCodes.Brfalse, first), il.Create(OpCodes.Ldsfld, map), il.Create(OpCodes.Ldarg_0), il.Create(OpCodes.Ldarg_1), il.Create(OpCodes.Callvirt, mapInvoke), il.Create(OpCodes.Ret) }) il.InsertBefore(first, i); }
m.Write(dst); Console.WriteLine($"patched {n}");
