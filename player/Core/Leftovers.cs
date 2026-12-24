using System.Collections; using System.Diagnostics; using System.Reflection;
using RimWorld; using RimWorld.Planet; using Verse;
namespace Player;
/// The game holds every piece of the map several times: as its own lists, as the engine's Unity-style copy, in the engine's storage and on the graphics chip. A PC has room for that, an iPad does not.
/// While a map is played, a little at a time, this empties what is never read again. The engine rebuilds its Unity-style copy from its storage if something asks for it.
static class Leftovers
{
    const BindingFlags All = BindingFlags.Instance | BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;
    static readonly FieldInfo sections = Of(typeof(MapDrawer), "sections"), layers = Of(typeof(Section), "layers"), planetMeshes = Of(typeof(WorldDrawLayerBase), "subMeshes"), worker = Of(typeof(FeatureDef), "workerInt");
    static readonly Action<UnityEngine.Mesh> flush = Call("FlushCompat"), discard = Call("DiscardCompatCache");
    static FieldInfo Of(Type t, string n) => t.GetField(n, All) ?? throw new MissingFieldException(t.Name, n);
    static Action<UnityEngine.Mesh> Call(string n) => typeof(UnityEngine.Mesh).GetMethod(n, All, Type.EmptyTypes)!.CreateDelegate<Action<UnityEngine.Mesh>>();
    static readonly Stopwatch watch = new(); static readonly WeakReference game = new(null), building = new(null); // weak, so that an old colony is not kept while the next one loads
    static int at, planetAt; static bool off = Environment.GetEnvironmentVariable("PLAYER_KEEP_ALL") == "1"; // for comparing in tests
    public static int Emptied;
    /// A new or loaded map builds all its sections in one go. The engine reports every finished mesh, which is the chance to empty the sections before it, so that the peak stays low.
    static int done, reports; static bool inside;
    public static void Watch() => Waylith.Graphics.Meshes.Mesh.UploadRequested += _ =>
    {
        if (off || inside || ++reports % 32 != 0 || Current.Game?.Maps is not { Count: > 0 } maps) return; inside = true;
        try
        {
            if (!LongEventHandler.AnyEventNowOrWaiting) { if (WorldRendererUtility.WorldRendered) for (int i = 0; i < 4; i++) Planet(); return; }
            var map = maps[^1]; if (map.mapDrawer == null || sections.GetValue(map.mapDrawer) is not Section[,] all) return; if (map != building.Target) { building.Target = map; done = 0; }
            int wide = all.GetLength(1); while (done + 1 < all.Length && all[(done + 1) / wide, (done + 1) % wide] != null) { Section(all[done / wide, done % wide]); done++; }
        }
        catch (Exception e) { off = true; Console.WriteLine("[leftovers] stopped: " + e); }
        finally { inside = false; }
    };
    static void Section(Section s) { foreach (var l in (List<SectionLayer>)layers.GetValue(s)!) if (!l.Dirty && FromScratch(l)) foreach (var m in l.subMeshes) Empty(m, true); }
    public static void Step()
    {
        if (off || Current.ProgramState != ProgramState.Playing || LongEventHandler.AnyEventNowOrWaiting || Find.CurrentMap is not { } map) return;
        try
        {
            if (game.Target != Current.Game) { game.Target = Current.Game; at = planetAt = 0; WorldMaking(); }
            if (sections.GetValue(map.mapDrawer) is not Section[,] all || all.Length == 0) return; watch.Restart();
            for (int n = 0; n < 4 && watch.Elapsed.TotalMilliseconds < 2; n++)
            {
                at = (at + 1) % all.Length; var s = all[at / all.GetLength(1), at % all.GetLength(1)]; if (s == null || s.dirtyFlags != 0) continue;
                Section(s);
            }
            if (at % 4 == 0) Planet();
        }
        catch (Exception e) { off = true; Console.WriteLine("[leftovers] stopped: " + e); }
    }
    /// Only layers that begin each rebuild by clearing everything. The others (light, fog, snow, sand) change their colours in place and need their lists.
    static bool FromScratch(SectionLayer l) => l is SectionLayer_Things or SectionLayer_Terrain or SectionLayer_TerrainScatter or SectionLayer_TerrainEdges or SectionLayer_BuildingsDamage or SectionLayer_EdgeShadows || l.GetType().Name == "SectionLayer_SunShadows";
    static void Planet()
    {
        var all = Find.WorldGrid?.PlanetLayers; if (all == null) return; int i = 0, turn = planetAt++, count = 0; foreach (var p in all) count += p.Value.WorldDrawLayers.Count; if (count == 0) return; turn %= count;
        foreach (var p in all) foreach (var l in p.Value.WorldDrawLayers) if (i++ == turn && !l.Dirty && l is not WorldDrawLayer_Pollution) foreach (var m in (List<LayerSubMesh>)planetMeshes.GetValue(l)!) Empty(m, l is not WorldDrawLayer_RaycastableGrid); // taps on the planet are looked up in that one
    }
    static void Empty(LayerSubMesh m, bool copy)
    {
        if (!m.finalized || m.verts.Capacity == 0) return; Emptied++;
        Free(m.verts); Free(m.tris); Free(m.colors); Free(m.uvs); Free(m.uvsChannelTwo); Free(m.normals); Free(m.pollution);
        if (copy) { flush(m.mesh); discard(m.mesh); }
    }
    static void Free<T>(List<T> l) { l.Clear(); l.Capacity = 0; }
    /// Naming the seas and mountain ranges of a new planet leaves its working lists behind. The game makes new ones when it needs them.
    static void WorldMaking()
    {
        foreach (var d in DefDatabase<FeatureDef>.AllDefsListForReading) worker.SetValue(d, null);
        foreach (var t in new[] { typeof(FeatureWorker), typeof(GenPlanetMorphology) }) foreach (var f in t.GetFields(All)) if (f.IsStatic && !f.IsLiteral) switch (f.GetValue(null))
        {
            case Array when !f.IsInitOnly: f.SetValue(null, null); break;
            case HashSet<PlanetTile> h: h.Clear(); h.TrimExcess(); break;
            case IList l when l is not Array: l.Clear(); l.GetType().GetProperty("Capacity")?.SetValue(l, 0); break;
        }
    }
}
