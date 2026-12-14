// SPDX-License-Identifier: GPL-2.0-or-later
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Logging;
using Zeus.Plugins.Contracts;
using Zeus.Plugins.Contracts.Extensions;

namespace KQ4WLR.Gm102WattMeter;

/// <summary>
/// GM-102 Watt Meter entry point. Shows the GM-102 SWR and wattmeter's readings
/// in a Zeus panel and lets the operator change the meter's own settings.
/// </summary>
/// <remarks>
/// The plugin declares no radio capability: it never reads or changes radio
/// state, never keys a transmitter, and has nothing to do with PureSignal. Its
/// only outside contact is the meter's data, reached on this computer or the
/// local network (NetworkAccess).
/// </remarks>
public sealed class Gm102Plugin : IZeusPlugin, IBackendPlugin
{
    private IPluginContext? _context;
    private MeterHub? _hub;

    /// <summary>Time source; tests substitute their own.</summary>
    internal TimeProvider Time { get; init; } = TimeProvider.System;

    /// <summary>Tests stand in for the GM-102 app with an in-memory handler.</summary>
    internal Func<int, HttpMessageHandler?> AppHandlerFactory { get; init; } = _ => null;

    internal MeterHub? Hub => _hub;

    public async Task InitializeAsync(IPluginContext context, CancellationToken ct)
    {
        _context = context;
        var hub = new MeterHub(context.Settings, context.Logger, Time) { AppHandlerFactory = AppHandlerFactory };
        // Reconnecting runs in the background; this only reads the saved settings.
        await hub.LoadAsync(ct).ConfigureAwait(false);
        _hub = hub;
        context.Logger.LogInformation("GM-102 Watt Meter {Version} started", context.Manifest.Version);
    }

    public async Task ShutdownAsync(CancellationToken ct)
    {
        var hub = _hub;
        _hub = null;
        if (hub is not null) await hub.DisposeAsync().ConfigureAwait(false);
        _context?.Logger.LogInformation("GM-102 Watt Meter stopped");
        _context = null;
    }

    public void MapEndpoints(IEndpointRouteBuilder endpoints) =>
        Api.MeterEndpoints.Map(endpoints, () => _hub, () => _context?.Manifest.Version ?? "0.0.0");
}
