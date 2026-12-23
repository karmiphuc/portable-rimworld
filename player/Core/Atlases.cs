using System.Reflection;
using Verse;
namespace Player;
/// The game packs its small pictures into very large sheets to save PC graphics calls. That costs far more memory than an iPad has to spare,
/// so the queue of pictures to pack is kept empty and the game falls back to the pictures themselves. Only state is set; no game code changes.
static class Atlases
{
    sealed class Forgetful : IEqualityComparer<TextureAtlasGroupKey>
    {
        public Action? Clear;
        public bool Equals(TextureAtlasGroupKey a, TextureAtlasGroupKey b) => a.Equals(b);
        public int GetHashCode(TextureAtlasGroupKey k) { Clear?.Invoke(); return k.GetHashCode(); }
    }
    static FieldInfo Field(string name) => typeof(GlobalTextureAtlasManager).GetField(name, BindingFlags.NonPublic | BindingFlags.Static) ?? throw new MissingFieldException(name);
    public static void Skip()
    {
        try
        {
            var f = Field("buildQueue"); var c = new Forgetful(); var queue = (System.Collections.IDictionary)Activator.CreateInstance(f.FieldType, c)!;
            c.Clear = () => { if (queue.Count > 0) queue.Clear(); }; f.SetValue(null, queue);
        }
        catch (Exception e) { Console.WriteLine("[atlas] kept: " + e.Message); }
    }
    /// The last picture queued still makes one small sheet; forget it so it is drawn directly too.
    public static void Drop()
    {
        try { ((System.Collections.IList)Field("staticTextureAtlases").GetValue(null)!).Clear(); Field("evictableSources").SetValue(null, new HashSet<UnityEngine.Texture2D>()); Field("evictableCores").SetValue(null, new HashSet<Waylith.Rendering.Texture2D>()); }
        catch (Exception e) { Console.WriteLine("[atlas] " + e.Message); }
    }
}
