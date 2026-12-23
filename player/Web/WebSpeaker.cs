using System.Runtime.InteropServices.JavaScript;
namespace Player;
sealed partial class WebSpeaker : ISpeaker
{
    const string M = "sound";
    [JSImport("info", M)] internal static partial string Inf(double at, int size);
    [JSImport("start", M)] internal static partial void Sta(int v, double at, int size, bool isLong, bool loop, double pos, double delay, double rate, double gain, double pan);
    [JSImport("change", M)] internal static partial void Cha(int v, double gain, double pan, double rate, bool loop);
    [JSImport("stop", M)] internal static partial void Sto(int v);
    public string Info(double at, int size) => Inf(at, size);
    public void Start(int v, double at, int size, bool isLong, bool loop, double pos, double delay, double rate, double gain, double pan) => Sta(v, at, size, isLong, loop, pos, delay, rate, gain, pan);
    public void Change(int v, double gain, double pan, double rate, bool loop) => Cha(v, gain, pan, rate, loop);
    public void Stop(int v) => Sto(v);
}
