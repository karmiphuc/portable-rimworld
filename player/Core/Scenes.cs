using TMPro;
using UnityEngine;
using UnityEngine.Audio;
using UnityEngine.SceneManagement;
using UnityStandardAssets.ImageEffects;
using Verse;
using Waylith.Audio;
using Waylith.UnityCompat;
namespace Player;
/// The two scenes and the few shared assets that the game looks up by name.
static class Scenes
{
    public static void Register(UnityWorld world)
    {
        world.RegisterResource("Sounds/AudioMixer", typeof(AudioMixer), Mixer());
        var token = GameObject.CreateAssetToken("WorldText"); AddLabel(token);
        world.RegisterPrefab("Prefabs/WorldText", typeof(GameObject), token, () => { var g = new GameObject("WorldText"); AddLabel(g); return g; });
        SceneManager.RegisterScene("Entry", Entry);
        SceneManager.RegisterScene("Play", Play);
        SceneManager.SetInitialScene("Entry");
    }
    static void AddLabel(GameObject g)
    {
        g.layer = LayerMask.NameToLayer("WorldText");
        g.AddComponent<MeshFilter>(); g.AddComponent<MeshRenderer>();
        g.AddComponent<TextMeshPro>().font = new TMP_FontAsset(2);
    }
    static AudioMixer Mixer()
    {
        var mixer = new AudioMixer { name = "AudioMixer" };
        void Add(string n) => mixer.AddGroup(n, AudioBackend.Current!.CreateGroup(n, null));
        string[] bands = ["Main", "DuckLow", "DuckMed", "DuckHigh", "DuckMax"];
        Add("MainOutput"); Add("World_RS");
        foreach (var b in bands) { if (b != "Main") Add(b); foreach (var d in new[] { "Close", "Medium", "Far" }) Add($"{b}_RS_{d}"); }
        mixer.SetFloat("WorldReverbSend", 0f);
        return mixer;
    }
    static Camera NewCamera(CameraClearFlags clear)
    {
        var cam = new GameObject("Camera", typeof(Camera), typeof(AudioListener)).GetComponent<Camera>();
        cam.clearFlags = clear; cam.allowHDR = false; return cam;
    }
    static void Entry()
    {
        NewCamera(CameraClearFlags.Color).backgroundColor = Color.clear;
        var root = new GameObject("GameRoot"); root.AddComponent<RimWorld.LatestVersionGetter>(); root.AddComponent<Root_Entry>();
    }
    static void Play()
    {
        var down = Quaternion.Euler(90f, 0f, 0f);
        var cam = NewCamera(CameraClearFlags.Depth);
        cam.orthographic = true;
        cam.backgroundColor = new Color(0.11f, 0.11f, 0.105f, 0.02f);
        cam.cullingMask = ~LayerMask.GetMask("UI", "World", "WorldText", "WorldSkybox", "GravshipMask", "WaterDepth");
        cam.transform.rotation = down;
        cam.gameObject.AddComponent<CameraDriver>();
        cam.gameObject.AddComponent<ColorCorrectionCurves>();
        var sub = new GameObject("Subcameras"); sub.transform.rotation = down; sub.AddComponent<SubcameraDriver>();
        var root = new GameObject("GameRoot"); root.AddComponent<RimWorld.LatestVersionGetter>(); root.AddComponent<Root_Play>();
    }
}
