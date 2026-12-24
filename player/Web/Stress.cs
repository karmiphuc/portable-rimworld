using System.Runtime.CompilerServices; using System.Runtime.InteropServices.JavaScript;
using RimWorld; using Verse; using Verse.AI.Group;
namespace Player;
/// For tests only: puts a running game under load. The player never calls it.
public static partial class Program
{
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static string Stress(string what, int n)
    {
        var map = Find.CurrentMap; if (map == null) return "no map"; int done = 0; var mid = map.mapPawns.FreeColonistsSpawned.FirstOrDefault()?.Position ?? map.Center;
        IntVec3 Near(int r) => CellFinder.TryFindRandomCellNear(mid, map, r, c => c.Standable(map) && !c.Fogged(map), out var c) ? c : mid;
        switch (what)
        {
            case "raid": var p = StorytellerUtility.DefaultParmsNow(IncidentCategoryDefOf.ThreatBig, map); p.points = n; p.forced = true; return $"raid {IncidentDefOf.RaidEnemy.Worker.TryExecute(p)}, pawns {map.mapPawns.AllPawnsSpawnedCount}";
            case "people": for (; done < n; done++) GenSpawn.Spawn(PawnGenerator.GeneratePawn(PawnKindDefOf.Colonist, Faction.OfPlayer), Near(12), map); break;
            case "animals": var kinds = map.Biome.AllWildAnimals.ToList(); for (; done < n; done++) GenSpawn.Spawn(PawnGenerator.GeneratePawn(kinds[done % kinds.Count]), Near(40), map); break;
            case "fire": for (int i = 0; i < n; i++) if (FireUtility.TryStartFireIn(Near(30), map, .5f, null)) done++; break;
            case "base": // rooms of 7 by 7 with walls, floor, a door and stored goods
                foreach (var at in CellRect.CenteredOn(mid, n).ClipInsideMap(map).ContractedBy(2)) { if (at.GetFirstPawn(map) != null || !at.GetTerrain(map).affordances.Contains(TerrainAffordanceDefOf.Heavy)) continue; int x = at.x % 7, z = at.z % 7; foreach (var t in at.GetThingList(map).ToList()) if (t is not Pawn && t.def.destroyable) t.Destroy(); map.terrainGrid.SetTerrain(at, TerrainDefOf.WoodPlankFloor); if (x == 3 && z == 0) Put(ThingDefOf.Door); else if (x == 0 || z == 0) Put(ThingDefOf.Wall); else if (x == 2) { var s = ThingMaker.MakeThing(ThingDefOf.Steel); s.stackCount = 75; GenSpawn.Spawn(s, at, map); done++; } void Put(ThingDef d) { var b = ThingMaker.MakeThing(d, ThingDefOf.WoodLog); b.SetFaction(Faction.OfPlayer); GenSpawn.Spawn(b, at, map); done++; } } break;
        }
        return $"{what} {done}, pawns {map.mapPawns.AllPawnsSpawnedCount}, things {map.listerThings.AllThings.Count}";
    }
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static void Speed(int s) => Find.TickManager.CurTimeSpeed = (TimeSpeed)s;
    [JSExport, MethodImpl(MethodImplOptions.NoInlining)] internal static void Menu() => GenScene.GoToMainMenu();
}
