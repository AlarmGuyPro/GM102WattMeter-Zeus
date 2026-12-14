// SPDX-License-Identifier: GPL-2.0-or-later
using System.Text.Json;
using GM102.Core;
using GM102.Protocol;
using KQ4WLR.Gm102WattMeter.Link;
using Microsoft.Extensions.Logging;
using Zeus.Plugins.Contracts;

namespace KQ4WLR.Gm102WattMeter;

/// <summary>How the plugin reaches the meter.</summary>
public static class LinkKinds
{
    /// <summary>Through the GM-102 Watt Meter desktop app on this computer.</summary>
    public const string App = "app";
    /// <summary>A serial-to-network server that carries the meter's serial stream over TCP.</summary>
    public const string Tcp = "tcp";
    /// <summary>The built-in pretend meter, for trying the panel with no hardware.</summary>
    public const string Simulator = "sim";
    /// <summary>A pretend meter that steps through high SWR, for trying the alarm.</summary>
    public const string SimulatorHighSwr = "sim-swr";

    public static bool IsKnown(string? kind) => kind is App or Tcp or Simulator or SimulatorHighSwr;
}

/// <summary>The connection settings the operator last used. Saved in the plugin's own settings store.</summary>
public sealed record LinkConfig
{
    public const int DefaultAppPort = 8102;
    public const int DefaultTcpPort = 4102;

    public string Kind { get; init; } = LinkKinds.App;
    public int AppPort { get; init; } = DefaultAppPort;
    public string TcpHost { get; init; } = "";
    public int TcpPort { get; init; } = DefaultTcpPort;
    /// <summary>Reconnect when Zeus starts. Set by Connect, cleared by Disconnect.</summary>
    public bool AutoConnect { get; init; }
}

/// <summary>A request that can't be carried out; the message is shown to the operator.</summary>
public sealed class MeterRequestException(int statusCode, string message) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
}

/// <summary>
/// Holds the one active meter session and remembers the connection settings.
/// The plugin reads the meter only: it never touches the radio.
/// </summary>
public sealed class MeterHub(IPluginSettings settings, ILogger log, TimeProvider? time = null) : IAsyncDisposable
{
    internal const string ConfigKey = "connection";
    internal const string PrefsKey = "ui-prefs";
    internal const int MaxPrefsChars = 16 * 1024;

    private readonly SemaphoreSlim _lock = new(1, 1);
    private readonly TimeProvider _time = time ?? TimeProvider.System;
    private MeterSession? _session;
    private LinkConfig _config = new();

    /// <summary>Tests replace this to stand in for the GM-102 app without a socket.</summary>
    internal Func<int, HttpMessageHandler?> AppHandlerFactory { get; init; } = _ => null;

    /// <summary>What was sent and received, for the Debug tab. Memory only, bounded.</summary>
    public TrafficLog Traffic { get; } = new(capacity: 1500, eventCapacity: 300);

    public LinkConfig Config => _config;

    public MeterSnapshot Snapshot => _session?.Snapshot
        ?? new MeterSnapshot(ConnectionState.Disconnected, null, null, null, null, 0, null);

    /// <summary>Loads the saved settings and reconnects if the meter was connected when Zeus last closed.</summary>
    public async Task LoadAsync(CancellationToken ct)
    {
        try
        {
            string? json = await settings.GetAsync<string>(ConfigKey, ct).ConfigureAwait(false);
            if (!string.IsNullOrWhiteSpace(json))
                _config = Sanitize(JsonSerializer.Deserialize<LinkConfig>(json, Json.Options) ?? new());
        }
        catch (JsonException)
        {
            _config = new(); // unreadable settings: start fresh
        }
        if (!_config.AutoConnect) return;
        await _lock.WaitAsync(ct).ConfigureAwait(false);
        try { Start(_config); }
        finally { _lock.Release(); }
    }

    /// <summary>Checks a requested connection and returns it in the form that is saved.</summary>
    public LinkConfig Validate(string? kind, int? appPort, string? tcpHost, int? tcpPort)
    {
        if (!LinkKinds.IsKnown(kind)) throw new MeterRequestException(400, "Choose how to connect to the meter.");
        var next = _config with { Kind = kind! };
        if (kind == LinkKinds.App)
        {
            int port = appPort ?? next.AppPort;
            if (!LocalAddress.IsValidPort(port)) throw new MeterRequestException(400, "The port must be a number from 1 to 65535.");
            next = next with { AppPort = port };
        }
        else if (kind == LinkKinds.Tcp)
        {
            if (!LocalAddress.TryNormalizeHost(tcpHost ?? next.TcpHost, out string host, out string? error))
                throw new MeterRequestException(400, error!);
            // An address typed as numbers can be checked now; a name is checked when it is looked up.
            if (System.Net.IPAddress.TryParse(host, out var literal) && !LocalAddress.IsLocal(literal))
                throw new MeterRequestException(400, $"{host} isn't on this computer or the local network. The meter must be reached locally.");
            int port = tcpPort ?? next.TcpPort;
            if (!LocalAddress.IsValidPort(port)) throw new MeterRequestException(400, "The port must be a number from 1 to 65535.");
            next = next with { TcpHost = host, TcpPort = port };
        }
        return next;
    }

    public async Task ConnectAsync(LinkConfig config, CancellationToken ct)
    {
        await _lock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            await StopAsync().ConfigureAwait(false);
            _config = config with { AutoConnect = true };
            Start(_config);
            await SaveConfigAsync(ct).ConfigureAwait(false);
        }
        finally { _lock.Release(); }
    }

    public async Task DisconnectAsync(CancellationToken ct)
    {
        await _lock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            await StopAsync().ConfigureAwait(false);
            _config = _config with { AutoConnect = false };
            await SaveConfigAsync(ct).ConfigureAwait(false);
        }
        finally { _lock.Release(); }
    }

    /// <summary>Changes one of the meter's own settings (for example the meter face).</summary>
    public async Task<string> SendSettingAsync(string? tag, int value, CancellationToken ct)
    {
        if (tag is null || !Gm102Commands.TryBuild(tag, value, out string? command))
            throw new MeterRequestException(400, $"{tag}={value} isn't a setting the meter accepts.");
        var session = _session ?? throw new MeterRequestException(409, "The meter isn't connected.");
        try
        {
            await session.SendAsync(command, ct).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is InvalidOperationException or IOException or TimeoutException)
        {
            throw new MeterRequestException(409, ex.Message);
        }
        return command;
    }

    public async Task<string?> LoadPrefsAsync(CancellationToken ct) =>
        await settings.GetAsync<string>(PrefsKey, ct).ConfigureAwait(false);

    /// <summary>Saves the panel's display preferences as the JSON object the panel sent.</summary>
    public async Task SavePrefsAsync(string json, CancellationToken ct)
    {
        if (json.Length > MaxPrefsChars) throw new MeterRequestException(413, "The preferences are too large.");
        using (var doc = JsonDocument.Parse(json))
        {
            if (doc.RootElement.ValueKind != JsonValueKind.Object)
                throw new MeterRequestException(400, "Expected an object.");
        }
        await settings.SetAsync(PrefsKey, json, ct).ConfigureAwait(false);
    }

    private void Start(LinkConfig config)
    {
        string name;
        Func<IMeterTransport> factory;
        switch (config.Kind)
        {
            case LinkKinds.Tcp:
                var tcp = new TcpTransport(config.TcpHost, config.TcpPort);
                name = tcp.Name;
                factory = () => new TcpTransport(config.TcpHost, config.TcpPort);
                break;
            case LinkKinds.Simulator:
                name = SimulatedTransport.PortName;
                factory = () => new SimulatedTransport();
                break;
            case LinkKinds.SimulatorHighSwr:
                name = SimulatedTransport.HighSwrPortName;
                factory = () => new SimulatedTransport(highSwr: true);
                break;
            default:
                name = AppLinkTransport.DisplayName;
                factory = () => new AppLinkTransport(config.AppPort, AppHandlerFactory(config.AppPort));
                break;
        }
        var session = new MeterSession(name, factory, _time, Traffic);
        _session = session;
        session.Start();
        log.LogInformation("GM-102: connecting through {Link}", name);
    }

    private async Task StopAsync()
    {
        var session = _session;
        _session = null;
        if (session is null) return;
        await session.DisposeAsync().ConfigureAwait(false);
        log.LogInformation("GM-102: disconnected");
    }

    private Task SaveConfigAsync(CancellationToken ct) =>
        settings.SetAsync(ConfigKey, JsonSerializer.Serialize(_config, Json.Options), ct);

    private static LinkConfig Sanitize(LinkConfig c)
    {
        string kind = LinkKinds.IsKnown(c.Kind) ? c.Kind : LinkKinds.App;
        string host = LocalAddress.TryNormalizeHost(c.TcpHost, out string normalized, out _) ? normalized : "";
        bool usable = kind != LinkKinds.Tcp || host.Length > 0;
        return new LinkConfig
        {
            Kind = kind,
            AppPort = LocalAddress.IsValidPort(c.AppPort) ? c.AppPort : LinkConfig.DefaultAppPort,
            TcpHost = host,
            TcpPort = LocalAddress.IsValidPort(c.TcpPort) ? c.TcpPort : LinkConfig.DefaultTcpPort,
            AutoConnect = c.AutoConnect && usable,
        };
    }

    public async ValueTask DisposeAsync()
    {
        // Shutdown: stop the session but keep AutoConnect as it is, so the meter
        // comes back by itself the next time Zeus starts.
        var session = _session;
        _session = null;
        if (session is not null) await session.DisposeAsync().ConfigureAwait(false);
        _lock.Dispose();
    }
}

internal static class Json
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);
}
