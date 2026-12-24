using System.Collections; using System.Reflection; using System.Runtime.CompilerServices; using System.Runtime.InteropServices; using System.Runtime.InteropServices.JavaScript; using System.Text;
namespace Player;
/// A test tool: walks everything the game holds in memory and lists the largest kinds and the largest single arrays, with the path that leads to them. The player never calls it.
public static partial class Program
{
    sealed class Same : IEqualityComparer<object> { public new bool Equals(object? a, object? b) => ReferenceEquals(a, b); public int GetHashCode(object o) => RuntimeHelpers.GetHashCode(o); }
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static string Census(int kb)
    {
        const BindingFlags F = BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly;
        var seen = new HashSet<object>(new Same()); var todo = new Queue<(object o, string path)>(); var kinds = new Dictionary<Type, (int n, long b)>(); var big = new Dictionary<string, (int n, long b)>(); var plan = new Dictionary<Type, FieldInfo[]>(); long total = 0;
        static bool Plain(Type t) => t.IsPrimitive || t.IsEnum || t.IsPointer || t.IsByRefLike || t == typeof(decimal);
        var holds = new Dictionary<Type, bool>(); bool Holds(Type t) { if (!t.IsValueType) return !t.IsPointer; if (Plain(t)) return false; if (holds.TryGetValue(t, out var h)) return h; holds[t] = false; for (int i = 0; i < 1; i++) h = t.GetFields(F).Any(f => Kept(f)); return holds[t] = h; }
        bool Kept(FieldInfo f) { try { return !f.FieldType.IsByRefLike && Holds(f.FieldType); } catch { return false; } }
        FieldInfo[] Fields(Type t) { if (plan.TryGetValue(t, out var a)) return a; var l = new List<FieldInfo>(); for (var b = t; b != null; b = b.BaseType) l.AddRange(b.GetFields(F).Where(f => Kept(f))); return plan[t] = l.ToArray(); }
        void Push(object? o, string path) { if (o is null or Type or MemberInfo or Assembly or Module) return; if (o.GetType().IsValueType) { Inside(o, path); return; } if (seen.Add(o)) todo.Enqueue((o, path)); }
        void Inside(object o, string path) { foreach (var f in Fields(o.GetType())) { object? v; try { v = f.GetValue(o); } catch { continue; } if (v != null) Push(v, (path.Length > 220 ? "~" + path[^150..] : path) + "." + f.Name); } }
        foreach (var a in System.Runtime.Loader.AssemblyLoadContext.Default.Assemblies)
        {
            Type?[] ts; try { ts = a.GetTypes(); } catch (ReflectionTypeLoadException e) { ts = e.Types; }
            foreach (var t in ts) { if (t is null || t.ContainsGenericParameters) continue; FieldInfo[] fs; try { fs = t.GetFields(BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly); } catch { continue; } foreach (var f in fs) { if (f.IsLiteral || !Kept(f)) continue; try { Push(f.GetValue(null), t.Name + "." + f.Name); } catch { } } }
        }
        foreach (var pool in new object[] { System.Buffers.ArrayPool<byte>.Shared, System.Buffers.ArrayPool<char>.Shared, System.Buffers.ArrayPool<int>.Shared, System.Buffers.ArrayPool<float>.Shared, System.Buffers.ArrayPool<uint>.Shared }) { Push(pool, "POOL " + pool.GetType()); foreach (var f in pool.GetType().GetFields(BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public)) try { Push(f.GetValue(null), "POOL " + pool.GetType().GenericTypeArguments[0].Name + "." + f.Name); } catch { } }
        var bulk = new Dictionary<Type, int>(); var each = new Dictionary<Type, int>(); var watch = System.Diagnostics.Stopwatch.StartNew();
        while (todo.TryDequeue(out var x) && watch.Elapsed.TotalSeconds < 50)
        {
            var t = x.o.GetType(); long b;
            if (x.o is string s) b = 12 + s.Length * 2;
            else if (x.o is Array r)
            {
                var e = t.GetElementType()!; if (!each.TryGetValue(e, out int one)) { try { one = e.IsValueType ? e.IsEnum ? Marshal.SizeOf(Enum.GetUnderlyingType(e)) : e == typeof(bool) ? 1 : e == typeof(char) ? 2 : (int)typeof(Unsafe).GetMethod("SizeOf")!.MakeGenericMethod(e).Invoke(null, null)! : 4; } catch { one = 8; } each[e] = one; } b = 16 + r.LongLength * one;
                if (Holds(e)) foreach (var v in r) if (v != null) Push(v, (x.path.Length > 220 ? "~" + x.path[^150..] : x.path) + "[]");
            }
            else { b = 8; if (!bulk.TryGetValue(t, out var own)) { for (var q = t; q != null; q = q.BaseType) own += q.GetFields(F).Length * 5; bulk[t] = own; } b += own; Inside(x.o, x.path); }
            total += b; var k = kinds.GetValueOrDefault(t); kinds[t] = (k.n + 1, k.b + b); if (x.o is Array && b < kb * 1024L) { var seg = x.path.Split((char)46); var key = "small " + t.Name + " " + string.Join(".", seg.TakeLast(3)); var g = big.GetValueOrDefault(key); big[key] = (g.n + 1, g.b + b); } if (b >= kb * 1024L) { var key = t.Name + " " + x.path; var g = big.GetValueOrDefault(key); big[key] = (g.n + 1, g.b + b); }
        }
        var o = new StringBuilder($"{seen.Count} objects, {todo.Count} not looked at, {total / 1048576} MB found of {GC.GetTotalMemory(false) / 1048576} MB\n");
        foreach (var k in kinds.OrderByDescending(k => k.Value.b).Take(25)) o.Append($"{k.Value.b / 1048576.0:F1} MB x{k.Value.n} {k.Key}\n"); o.Append("-- largest\n");
        foreach (var k in big.OrderByDescending(k => k.Value.b).Take(60)) o.Append($"{k.Value.b / 1048576.0:F1} MB x{k.Value.n} {k.Key}\n"); return o.ToString();
    }
}
