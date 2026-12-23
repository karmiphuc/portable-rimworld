using System.Numerics;
using Waylith.Audio;
namespace Player;
/// Silent sound output, so the game can run before real sound is wired up.
public sealed class QuietAudio : AudioBackend
{
    sealed class Group : IAudioGroup { public float Volume { set { } } public bool Muted { set { } } public bool Paused { set { } } public float Pitch { set { } } }
    sealed class Sound(int channels, int frequency, long frames) : IAudioSound
    {
        public long LengthFrames => frames; public int Channels => channels; public int Frequency => frequency;
        public bool IsStream => false; public long ResidentBytes => 0; public bool InstancePerVoice => false;
        public bool TryReadPcm(Span<float> s, long o) { s.Clear(); return true; }
        public bool TryWritePcm(ReadOnlySpan<float> s, long o) => true;
        public void Release() { }
    }
    bool ready; readonly System.Diagnostics.Stopwatch clock = System.Diagnostics.Stopwatch.StartNew();
    public override string Name => "Quiet"; public override bool IsInitialized => ready;
    public override int SampleRate => 48000; public override int OutputChannels => 2; public override int DriverChannels => 2;
    public override int DspBufferFrames => 1024; public override double DspTime => clock.Elapsed.TotalSeconds; public override int PlayingVoices => 0;
    public override void Initialize(bool noAudio) => ready = true;
    public override void Shutdown() { } public override void Update() { }
    public override void SetMasterVolume(float v) { } public override void SetOutputPaused(bool p) { }
    public override void SetListener(Vector3 p, Vector3 f, Vector3 u) { }
    public override IAudioGroup CreateGroup(string n, IAudioGroup? p) => new Group();
    public override IAudioSound LoadSound(string path, bool streaming) => new Sound(2, 48000, 48000);
    public override IAudioSound LoadSoundFromMemory(ReadOnlySpan<byte> d, bool s) => new Sound(2, 48000, 48000);
    public override IAudioSound LoadSoundFromPcm16(ReadOnlySpan<byte> d, int c, int f) => new Sound(c, f, d.Length / 2 / Math.Max(1, c));
    public override IAudioSound CreateStreamSound(int c, int f, long n, IAudioStreamSource s) => new Sound(c, f, n);
    public override IAudioVoice? Play(IAudioSound s, IAudioGroup? g, bool paused, bool autoRelease) => null;
}
