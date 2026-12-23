using System.Reflection;
using Brutal.Logging;
using Microsoft.Extensions.Logging;
using Waylith.Logging;
namespace Player;
/// Starts the engine's log, which the game's own log window and error reports depend on. Works without a console or a second thread.
static class GameLog
{
    sealed class Lines(string category) : ILogger
    {
        static readonly Action<LogLevel, string, string, string?> publish = typeof(LogStream).GetMethod("Publish", BindingFlags.NonPublic | BindingFlags.Static)!.CreateDelegate<Action<LogLevel, string, string, string?>>();
        public IDisposable? BeginScope<T>(T state) where T : notnull => null;
        public bool IsEnabled(LogLevel level) => level >= LogLevel.Information && level != LogLevel.None;
        public void Log<T>(LogLevel level, EventId id, T state, Exception? e, Func<T, Exception?, string> text) { if (IsEnabled(level)) publish(level, category, text(state, e), level >= LogLevel.Warning ? Environment.StackTrace : null); }
    }
    sealed class Provider : ILoggerProvider { public ILogger CreateLogger(string category) => new Lines(category); public void Dispose() { } }
    public static void Start() => LogSystem.Initialize(static b => { b.AddProvider(new Provider()); b.SetMinimumLevel(LogLevel.Information); });
}
