// SPDX-License-Identifier: GPL-2.0-or-later
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace KQ4WLR.Gm102WattMeter.Api;

/// <summary>
/// HTTP surface for the GM-102 panel. The Zeus host mounts these under
/// <c>/api/plugins/io.github.alarmguypro.gm102wattmeter/</c>; the panel reaches
/// them only through <c>callBackend</c>.
/// </summary>
internal static class MeterEndpoints
{
    private const int MaxBodyChars = MeterHub.MaxPrefsChars;

    private delegate Task<IResult> Handler(HttpContext http);

    public static void Map(IEndpointRouteBuilder endpoints, Func<MeterHub?> hub, Func<string> version)
    {
        endpoints.MapGet("status", (Handler)(http => Run(http, hub, (h, _) =>
            Task.FromResult<object?>(Dto.Status(h.Snapshot, h.Config, version())))));

        endpoints.MapPost("connect", (Handler)(http => Run(http, hub, async (h, ct) =>
        {
            var body = await ReadAsync<ConnectRequest>(http, ct).ConfigureAwait(false);
            var config = h.Validate(body.Kind, body.AppPort, body.TcpHost, body.TcpPort);
            await h.ConnectAsync(config, ct).ConfigureAwait(false);
            return Dto.Status(h.Snapshot, h.Config, version());
        })));

        endpoints.MapPost("disconnect", (Handler)(http => Run(http, hub, async (h, ct) =>
        {
            await h.DisconnectAsync(ct).ConfigureAwait(false);
            return Dto.Status(h.Snapshot, h.Config, version());
        })));

        endpoints.MapPost("setting", (Handler)(http => Run(http, hub, async (h, ct) =>
        {
            var body = await ReadAsync<SettingRequest>(http, ct).ConfigureAwait(false);
            if (body.Value is not { } value) throw new MeterRequestException(400, "The setting needs a value.");
            return new SettingResult(await h.SendSettingAsync(body.Tag, value, ct).ConfigureAwait(false));
        })));

        // Display preferences (view, alarm levels). Kept in the plugin's settings store.
        endpoints.MapGet("prefs", (Handler)(async http =>
        {
            var h = hub();
            if (h is null) return Error(503, "starting", "The GM-102 plugin is still starting.");
            string? json = await h.LoadPrefsAsync(http.RequestAborted).ConfigureAwait(false);
            return Results.Text(string.IsNullOrWhiteSpace(json) ? "null" : json, "application/json");
        }));

        endpoints.MapPut("prefs", (Handler)(http => Run(http, hub, async (h, ct) =>
        {
            string text = await ReadTextAsync(http, ct).ConfigureAwait(false);
            await h.SavePrefsAsync(text, ct).ConfigureAwait(false);
            return new { saved = true };
        })));

        // Debug tab: what was received and sent.
        endpoints.MapGet("debug/log", (Handler)(http => Run(http, hub, (h, _) =>
        {
            long after = long.TryParse(http.Request.Query["after"], out long n) ? n : 0;
            return Task.FromResult<object?>(new TrafficPage(
                [.. h.Traffic.Since(after, 500).Select(Dto.Entry)], h.Traffic.RecordRx));
        })));

        endpoints.MapDelete("debug/log", (Handler)(http => Run(http, hub, (h, _) =>
        {
            h.Traffic.Clear();
            return Task.FromResult<object?>(new { cleared = true });
        })));

        endpoints.MapPut("debug/record", (Handler)(http => Run(http, hub, async (h, ct) =>
        {
            var body = await ReadAsync<RecordRequest>(http, ct).ConfigureAwait(false);
            if (body.Rx is { } rx) h.Traffic.RecordRx = rx;
            return new { recordingRx = h.Traffic.RecordRx };
        })));
    }

    private static async Task<IResult> Run(
        HttpContext http, Func<MeterHub?> getHub, Func<MeterHub, CancellationToken, Task<object?>> action)
    {
        var hub = getHub();
        if (hub is null) return Error(503, "starting", "The GM-102 plugin is still starting.");
        try
        {
            object? result = await action(hub, http.RequestAborted).ConfigureAwait(false);
            return Results.Json(result, Json.Options);
        }
        catch (MeterRequestException ex)
        {
            return Error(ex.StatusCode, "request", ex.Message);
        }
        catch (JsonException)
        {
            return Error(400, "request", "The request body wasn't valid JSON.");
        }
        catch (OperationCanceledException) when (http.RequestAborted.IsCancellationRequested)
        {
            return Error(499, "cancelled", "The request was cancelled.");
        }
        catch (Exception ex)
        {
            hub.Traffic.Error($"{http.Request.Method} {http.Request.Path}: {ex.GetType().Name}: {ex.Message}");
            return Error(500, "internal", $"The GM-102 plugin hit an unexpected error ({ex.GetType().Name}). Settings, Debug has the details.");
        }
    }

    private static IResult Error(int status, string kind, string message) =>
        Results.Json(new ErrorDto(message, kind), Json.Options, statusCode: status);

    private static async Task<T> ReadAsync<T>(HttpContext http, CancellationToken ct) where T : class
    {
        string text = await ReadTextAsync(http, ct).ConfigureAwait(false);
        if (string.IsNullOrWhiteSpace(text)) throw new MeterRequestException(400, "The request needs a body.");
        return JsonSerializer.Deserialize<T>(text, Json.Options)
            ?? throw new MeterRequestException(400, "The request needs a body.");
    }

    /// <summary>Reads a small body. Doesn't trust Content-Length, which is missing for chunked requests.</summary>
    private static async Task<string> ReadTextAsync(HttpContext http, CancellationToken ct)
    {
        using var reader = new StreamReader(http.Request.Body);
        char[] buffer = new char[MaxBodyChars + 1];
        int read = await reader.ReadBlockAsync(buffer.AsMemory(), ct).ConfigureAwait(false);
        if (read > MaxBodyChars) throw new MeterRequestException(413, "The request is too large.");
        return new string(buffer, 0, read);
    }
}
