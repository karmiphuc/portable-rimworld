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
// The engine knows Windows, macOS and Linux only. A browser page is closest to Linux (paths, file rules).
var os = m.GetType("System.OperatingSystem");
var isLinux = os.Methods.Single(x => x.Name == "IsLinux"); isLinux.Body.Instructions.Clear(); isLinux.Body.ExceptionHandlers.Clear();
var l = isLinux.Body.GetILProcessor(); l.Emit(OpCodes.Ldc_I4_1); l.Emit(OpCodes.Ret);
var gp = os.Methods.Single(x => x.Name == "get_Platform"); gp.Body.Instructions.Clear(); var g = gp.Body.GetILProcessor(); g.Emit(OpCodes.Ldc_I4_4); g.Emit(OpCodes.Ret); // PlatformID.Unix
var isPlat = os.Methods.Single(x => x.Name == "IsOSPlatform" && x.Parameters.Count == 1);
var eq = m.GetType("System.String").Methods.Single(x => x.Name == "Equals" && x.IsStatic && x.Parameters.Count == 3);
var q = isPlat.Body.GetILProcessor(); var f0 = isPlat.Body.Instructions[0];
foreach (var i in new[] { q.Create(OpCodes.Ldarg_0), q.Create(OpCodes.Ldstr, "LINUX"), q.Create(OpCodes.Ldc_I4_5), q.Create(OpCodes.Call, eq), q.Create(OpCodes.Brfalse, f0), q.Create(OpCodes.Ldc_I4_1), q.Create(OpCodes.Ret) }) q.InsertBefore(f0, i);
m.Write(dst); Console.WriteLine($"patched {n}");
