using System.Buffers.Binary;
using System.Numerics;
using Waylith.Assets;
using Waylith.Audio;
namespace Player;
/// Where sound goes. In the browser: Web Audio on the page.
public interface ISpeaker
{
    string Info(double at, int size);
    void Start(int voice, double at, int size, bool isLong, bool loop, double position, double delay, double rate, double gain, double pan);
    void Change(int voice, double gain, double pan, double rate, bool loop);
    void Stop(int voice);
}
/// Keeps track of what is playing and works out loudness and direction; the page only plays it.
public sealed class Sound(ISpeaker speaker) : AudioBackend
{
    sealed class Group(Group? parent) : IAudioGroup
    {
        float volume = 1, pitch = 1; bool muted, paused;
        public float Volume { set => volume = value; } public bool Muted { set => muted = value; } public bool Paused { set => paused = value; } public float Pitch { set => pitch = value; }
        public float AllVolume => muted ? 0 : volume * (parent?.AllVolume ?? 1); public float AllPitch => pitch * (parent?.AllPitch ?? 1); public bool AllPaused => paused || (parent?.AllPaused ?? false);
    }
    sealed class Clip(double at, int size, int channels, int rate, long frames) : IAudioSound
    {
        public double At => at; public int Size => size; public double Seconds => frames / (double)Math.Max(1, rate); public bool Long => Seconds > 20;
        public long LengthFrames => frames; public int Channels => channels; public int Frequency => rate;
        public bool IsStream => false; public long ResidentBytes => 0; public bool InstancePerVoice => false;
        public bool TryReadPcm(Span<float> s, long o) { s.Clear(); return true; }
        public bool TryWritePcm(ReadOnlySpan<float> s, long o) => true;
        public void Release() { }
    }
    sealed class Voice(Sound owner, int id, Clip clip, Group? group) : IAudioVoice
    {
        Group? group = group; double position, since, delay; bool paused = true, stopped, loop, muted, spatial, sounding; float volume = 1, pitch = 1, pan, near = 1, far = 500, level = 1; AudioRolloffModel model; Vector3 where; float sentGain, sentPan, sentRate; bool sentLoop; public bool Done => stopped;
        float Rate => Math.Clamp(pitch * (group?.AllPitch ?? 1), .06f, 8);
        double Position { get { if (paused) return position; var p = position + Math.Max(0, owner.now - since) * Rate; return loop && clip.Seconds > 0 ? p % clip.Seconds : p; } }
        void Mark() { position = Position; since = Math.Max(owner.now, since); }
        public bool IsPlaying { get { if (stopped) return false; if (paused || loop || Position < clip.Seconds) return true; stopped = true; return false; } }
        public long PositionFrames { get => (long)(Position * clip.Frequency); set { position = value / (double)clip.Frequency; since = owner.now; if (sounding) { speaker.Stop(id); sounding = false; } } }
        public void SetVolume(float v) => volume = v; public void SetMuted(bool m) => muted = m; public void SetPitch(float p) { Mark(); pitch = p; }
        public void SetPriority(int p) { } public void SetPaused(bool p) { if (p == paused) return; if (p) { position = Position; paused = true; } else { paused = false; since = owner.now + delay; } }
        public void SetLoop(bool l) { Mark(); loop = l; } public void SetGroup(IAudioGroup? g) => group = (Group?)g; public void SetPan(float p) => pan = p;
        public void SetMixMatrix(ReadOnlySpan<float> m, int o, int i) { }
        public void SetSpatial(bool on, float min, float max, AudioRolloffModel r, float l) { spatial = on; near = min; far = max; model = r; level = l; }
        public void SetPosition(float x, float y, float z) => where = new(x, y, z); public void SetDoppler(float f) { } public void SetSpread(float d) { } public void ScheduleStart(double d) => delay = Math.Max(0, d);
        public bool SetLowPass(bool e, float c, float q) => false; public bool SetHighPass(bool e, float c, float q) => false; public bool SetEcho(bool e, float a, float b, float c, float d) => false;
        public bool SetReverb(bool e, in ReverbParams p) => false; public bool SetChorus(bool e, float r, float d, float m) => false; public bool SetDistortion(bool e, float l) => false;
        public void EnableOutputTap() { } public void ReadOutput(Span<float> s, int c) => s.Clear();
        public void Stop() { stopped = true; if (sounding) { speaker.Stop(id); sounding = false; } }
        ISpeaker speaker => owner.Speaker;
        public void Update()
        {
            if (!IsPlaying) { if (sounding && !loop) sounding = false; return; } bool quiet = paused || (group?.AllPaused ?? false);
            if (quiet) { if (sounding) { speaker.Stop(id); sounding = false; } return; }
            float gain = muted ? 0 : volume * (group?.AllVolume ?? 1) * owner.master, p = pan;
            if (spatial)
            {
                var d = where - owner.ear; float r = d.Length(), a = model == AudioRolloffModel.Linear ? 1 - Math.Clamp((r - near) / Math.Max(.01f, far - near), 0, 1) : near / Math.Clamp(r, near, Math.Max(near, far));
                gain *= 1 + (a - 1) * level; p = r < .01f ? 0 : Math.Clamp(Vector3.Dot(d / r, owner.right), -1, 1) * .7f * level;
            }
            gain = Math.Clamp(gain, 0, 2);
            if (!sounding) { if (gain < .002f) return; double at = Position; speaker.Start(id, clip.At, clip.Size, clip.Long, loop, at, Math.Max(0, since - owner.now), Rate, gain, p); sounding = true; }
            else if (Math.Abs(gain - sentGain) < .004f && Math.Abs(p - sentPan) < .03f && Math.Abs(Rate - sentRate) < .005f && loop == sentLoop) return; else speaker.Change(id, gain, p, Rate, loop);
            sentGain = gain; sentPan = p; sentRate = Rate; sentLoop = loop;
        }
    }
    internal ISpeaker Speaker => speaker; readonly System.Diagnostics.Stopwatch clock = System.Diagnostics.Stopwatch.StartNew(); readonly List<Voice> voices = []; readonly Dictionary<double, Clip> clips = [];
    bool ready, held; double now, last; float master = 1; Vector3 ear, right = Vector3.UnitX; int next = 1;
    public override string Name => "Page"; public override bool IsInitialized => ready; public override int SampleRate => 48000; public override int OutputChannels => 2; public override int DriverChannels => 2;
    public override int DspBufferFrames => 1024; public override double DspTime => now; public override int PlayingVoices => voices.Count;
    public override void Initialize(bool noAudio) => ready = true; public override void Shutdown() { foreach (var v in voices) v.Stop(); }
    public override void Update() { var t = clock.Elapsed.TotalSeconds; if (!held) now += t - last; last = t; foreach (var v in voices) if (!held) v.Update(); voices.RemoveAll(static v => v.Done); }
    public override void SetMasterVolume(float v) => master = v; public override void SetOutputPaused(bool p) => held = p;
    public override void SetListener(Vector3 p, Vector3 f, Vector3 u) { ear = p; var r = Vector3.Cross(u, f); if (r.LengthSquared() > .0001f) right = Vector3.Normalize(r); }
    public override IAudioGroup CreateGroup(string n, IAudioGroup? p) => new Group((Group?)p);
    static bool Note(string path, out double at, out int size) { at = 0; size = 0; if (!ContentPack.TryGetStoredFile(path, out var b) || b.Length != 16 || BinaryPrimitives.ReadUInt32LittleEndian(b) != 0x31444e53) return false; at = BinaryPrimitives.ReadUInt32LittleEndian(b[4..]); size = BinaryPrimitives.ReadInt32LittleEndian(b[8..]); return true; }
    public override bool TryGetDecodedSize(string path, out long bytes) { bytes = Note(path, out _, out var n) ? n * 10L : 0; return bytes > 0; }
    public override IAudioSound LoadSound(string path, bool streaming)
    {
        if (!Note(path, out var at, out var size)) return Silence(1); if (clips.TryGetValue(at, out var c)) return c;
        var i = speaker.Info(at, size).Split(','); return clips[at] = new Clip(at, size, int.Parse(i[0]), int.Parse(i[1]), long.Parse(i[2]));
    }
    static Clip Silence(double seconds) => new(0, 0, 1, 48000, (long)(seconds * 48000));
    public override IAudioSound LoadSoundFromMemory(ReadOnlySpan<byte> d, bool s) => Silence(1);
    public override IAudioSound LoadSoundFromPcm16(ReadOnlySpan<byte> d, int c, int f) => new Clip(0, 0, c, f, d.Length / 2 / Math.Max(1, c));
    public override IAudioSound CreateStreamSound(int c, int f, long n, IAudioStreamSource s) => new Clip(0, 0, c, f, n);
    public override IAudioVoice? Play(IAudioSound s, IAudioGroup? g, bool paused, bool autoRelease)
    {
        if (s is not Clip { Size: > 0 } c || voices.Count >= 40) return null; var v = new Voice(this, next++, c, (Group?)g); if (!paused) v.SetPaused(false); voices.Add(v); return v;
    }
}
