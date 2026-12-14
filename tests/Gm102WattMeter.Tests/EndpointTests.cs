// SPDX-License-Identifier: GPL-2.0-or-later
using System.Net;
using System.Text;
using System.Text.Json;
using KQ4WLR.Gm102WattMeter;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Logging;

namespace Gm102WattMeter.Tests;

/// <summary>Hosts the plugin the way Zeus does: initialized, then mounted under /api/plugins/&lt;id&gt;/.</summary>
public sealed class PluginHost : IAsyncDisposable
{
    private readonly WebApplication _app;
    public Gm102Plugin Plugin { get; }
    public HttpClient Http { get; }
    public MemorySettings Settings { get; }

    private PluginHost(WebApplication app, Gm102Plugin plugin, HttpClient http, MemorySettings settings)
    {
        _app = app;
        Plugin = plugin;
        Http = http;
        Settings = settings;
    }

    public static async Task<PluginHost> StartAsync(MemorySettings? settings = null, bool initialize = true)
    {
        settings ??= new MemorySettings();
        var plugin = new Gm102Plugin();
        if (initialize) await plugin.InitializeAsync(new FakePluginContext { Settings = settings }, default);

        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        var app = builder.Build();
        plugin.MapEndpoints(app.MapGroup($"/api/plugins/{FakePluginContext.Id}"));
        await app.StartAsync();
        var http = new HttpClient { BaseAddress = new Uri($"{app.Urls.First()}/api/plugins/{FakePluginContext.Id}/") };
        return new PluginHost(app, plugin, http, settings);
    }

    public async Task<(HttpStatusCode Status, JsonElement Body)> SendAsync(HttpMethod method, string path, string? json = null)
    {
        using var request = new HttpRequestMessage(method, path);
        if (json is not null) request.Content = new StringContent(json, Encoding.UTF8, "application/json");
        using var response = await Http.SendAsync(request);
        string text = await response.Content.ReadAsStringAsync();
        using var doc = JsonDocument.Parse(text.Length == 0 ? "null" : text);
        return (response.StatusCode, doc.RootElement.Clone());
    }

    public Task<(HttpStatusCode Status, JsonElement Body)> GetAsync(string path) => SendAsync(HttpMethod.Get, path);
    public Task<(HttpStatusCode Status, JsonElement Body)> PostAsync(string path, string? json = null) => SendAsync(HttpMethod.Post, path, json);
    public Task<(HttpStatusCode Status, JsonElement Body)> PutAsync(string path, string json) => SendAsync(HttpMethod.Put, path, json);

    public async Task<JsonElement> StatusAsync()
    {
        var (status, body) = await GetAsync("status");
        Assert.Equal(HttpStatusCode.OK, status, "status code");
        return body;
    }

    public async ValueTask DisposeAsync()
    {
        Http.Dispose();
        await Plugin.ShutdownAsync(default);
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(2));
        try { await _app.StopAsync(cts.Token); } catch (OperationCanceledException) { }
        await _app.DisposeAsync();
    }
}

public static class EndpointTests
{
    private static string Error(JsonElement body) => body.GetProperty("error").GetString() ?? "";

    [Test]
    public static async Task A_new_install_starts_disconnected_with_the_default_connection()
    {
        await using var host = await PluginHost.StartAsync();
        var s = await host.StatusAsync();
        Assert.Equal("Disconnected", s.GetProperty("state").GetString());
        Assert.Equal(JsonValueKind.Null, s.GetProperty("reading").ValueKind, "reading");
        Assert.Equal("0.0.0-test", s.GetProperty("version").GetString());
        var link = s.GetProperty("link");
        Assert.Equal("app", link.GetProperty("kind").GetString());
        Assert.Equal(8102, link.GetProperty("appPort").GetInt32());
        Assert.Equal(4102, link.GetProperty("tcpPort").GetInt32());
        Assert.False(link.GetProperty("autoConnect").GetBoolean());
    }

    [Test]
    public static async Task Connecting_to_the_simulator_gives_readings_and_settings_in_the_documented_shape()
    {
        await using var host = await PluginHost.StartAsync();
        var (code, _) = await host.PostAsync("connect", """{"kind":"sim"}""");
        Assert.Equal(HttpStatusCode.OK, code);

        JsonElement s = default;
        await Wait.For(() =>
        {
            s = host.StatusAsync().GetAwaiter().GetResult();
            return s.GetProperty("frames").GetInt64() > 2;
        }, "simulated readings");
        Assert.Equal("Connected", s.GetProperty("state").GetString());
        Assert.Equal("Simulator", s.GetProperty("port").GetString());
        var reading = s.GetProperty("reading");
        foreach (string name in new[] { "forward", "reflected", "net", "swr", "returnLossDb", "peakForward", "forwardFullScale", "reflectedFullScale" })
            Assert.True(reading.TryGetProperty(name, out _), $"reading.{name}");
        var settings = s.GetProperty("settings");
        foreach (string tag in new[] { "MT", "SF", "SR", "PI", "PT", "HP", "HT", "SS", "DE", "MS" })
            Assert.True(settings.TryGetProperty(tag, out _), $"settings.{tag}");
        Assert.Equal(48, s.GetProperty("lastRawFrame").GetString()!.Length);

        // Change the meter face and see it come back in the meter's own status.
        int other = settings.GetProperty("MT").GetInt32() == 0 ? 1 : 0;
        var (setCode, set) = await host.PostAsync("setting", $$"""{"tag":"MT","value":{{other}}}""");
        Assert.Equal(HttpStatusCode.OK, setCode);
        Assert.Equal($"MT{other}", set.GetProperty("sent").GetString());
        await Wait.For(() => host.StatusAsync().GetAwaiter().GetResult().GetProperty("settings").GetProperty("MT").GetInt32() == other,
            "the meter face to change");

        var (dCode, d) = await host.PostAsync("disconnect");
        Assert.Equal(HttpStatusCode.OK, dCode);
        Assert.Equal("Disconnected", d.GetProperty("state").GetString());
        Assert.False(d.GetProperty("link").GetProperty("autoConnect").GetBoolean());
    }

    [Test]
    public static async Task Bad_requests_are_refused_with_a_message_for_the_operator()
    {
        await using var host = await PluginHost.StartAsync();

        var (code, body) = await host.PostAsync("connect", """{"kind":"usb"}""");
        Assert.Equal(HttpStatusCode.BadRequest, code);
        Assert.Equal("request", body.GetProperty("kind").GetString());

        (code, body) = await host.PostAsync("connect", """{"kind":"tcp","tcpHost":"8.8.8.8","tcpPort":4102}""");
        Assert.Equal(HttpStatusCode.BadRequest, code);
        Assert.Contains("local network", Error(body));

        (code, _) = await host.PostAsync("connect", """{"kind":"tcp","tcpHost":"http://192.168.1.2/x","tcpPort":4102}""");
        Assert.Equal(HttpStatusCode.BadRequest, code);

        (code, _) = await host.PostAsync("connect", """{"kind":"app","appPort":0}""");
        Assert.Equal(HttpStatusCode.BadRequest, code);

        (code, body) = await host.PostAsync("connect", "{not json");
        Assert.Equal(HttpStatusCode.BadRequest, code);
        Assert.Contains("valid JSON", Error(body));

        (code, _) = await host.PostAsync("connect");
        Assert.Equal(HttpStatusCode.BadRequest, code);

        // A setting with the meter disconnected, an unknown tag, a value out of range, no value.
        (code, body) = await host.PostAsync("setting", """{"tag":"MT","value":1}""");
        Assert.Equal(HttpStatusCode.Conflict, code);
        Assert.Contains("isn't connected", Error(body));
        (code, _) = await host.PostAsync("setting", """{"tag":"MS","value":1}""");
        Assert.Equal(HttpStatusCode.BadRequest, code);
        (code, _) = await host.PostAsync("setting", """{"tag":"MT","value":9}""");
        Assert.Equal(HttpStatusCode.BadRequest, code);
        (code, _) = await host.PostAsync("setting", """{"tag":"MT"}""");
        Assert.Equal(HttpStatusCode.BadRequest, code);
        (code, _) = await host.PostAsync("setting", """{"tag":"MT1\r\nSF3","value":1}""");
        Assert.Equal(HttpStatusCode.BadRequest, code);

        Assert.Equal("Disconnected", (await host.StatusAsync()).GetProperty("state").GetString(), "state after refused requests");
    }

    [Test]
    public static async Task Preferences_round_trip_and_are_bounded()
    {
        await using var host = await PluginHost.StartAsync();
        var (code, body) = await host.GetAsync("prefs");
        Assert.Equal(HttpStatusCode.OK, code);
        Assert.Equal(JsonValueKind.Null, body.ValueKind, "prefs before any are saved");

        (code, _) = await host.PutAsync("prefs", """{"display":"bars","alarm":{"warnAt":2.0}}""");
        Assert.Equal(HttpStatusCode.OK, code);
        (code, body) = await host.GetAsync("prefs");
        Assert.Equal("bars", body.GetProperty("display").GetString());
        Assert.Near(2.0, body.GetProperty("alarm").GetProperty("warnAt").GetDouble());

        (code, _) = await host.PutAsync("prefs", "[1,2,3]");
        Assert.Equal(HttpStatusCode.BadRequest, code);
        (code, _) = await host.PutAsync("prefs", "nope");
        Assert.Equal(HttpStatusCode.BadRequest, code);
        string big = "{\"x\":\"" + new string('a', 20_000) + "\"}";
        (code, _) = await host.PutAsync("prefs", big);
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, code);

        (_, body) = await host.GetAsync("prefs");
        Assert.Equal("bars", body.GetProperty("display").GetString(), "prefs after refused saves");
    }

    [Test]
    public static async Task The_connection_is_remembered_and_comes_back_after_a_restart()
    {
        var settings = new MemorySettings();
        await using (var first = await PluginHost.StartAsync(settings))
        {
            await first.PostAsync("connect", """{"kind":"sim-swr"}""");
        }
        // Shutting down keeps "connect again next time".
        await using (var second = await PluginHost.StartAsync(settings))
        {
            var s = await second.StatusAsync();
            Assert.Equal("sim-swr", s.GetProperty("link").GetProperty("kind").GetString());
            Assert.True(s.GetProperty("link").GetProperty("autoConnect").GetBoolean());
            await Wait.For(() => second.StatusAsync().GetAwaiter().GetResult().GetProperty("frames").GetInt64() > 0, "readings after restart");
            await second.PostAsync("disconnect");
        }
        // A deliberate disconnect is remembered too.
        await using var third = await PluginHost.StartAsync(settings);
        var after = await third.StatusAsync();
        Assert.Equal("Disconnected", after.GetProperty("state").GetString());
        Assert.False(after.GetProperty("link").GetProperty("autoConnect").GetBoolean());
        Assert.Equal("sim-swr", after.GetProperty("link").GetProperty("kind").GetString(), "the kind is still remembered");
    }

    [Test]
    public static async Task Damaged_saved_settings_do_not_stop_the_plugin_or_connect_anywhere()
    {
        var settings = new MemorySettings();
        settings.Values[MeterHub.ConfigKey] = "{broken";
        await using (var host = await PluginHost.StartAsync(settings))
            Assert.Equal("app", (await host.StatusAsync()).GetProperty("link").GetProperty("kind").GetString());

        settings.Values[MeterHub.ConfigKey] = """{"kind":"tcp","tcpHost":"http://evil/","tcpPort":99999,"appPort":-4,"autoConnect":true}""";
        await using var second = await PluginHost.StartAsync(settings);
        var s = await second.StatusAsync();
        Assert.Equal("Disconnected", s.GetProperty("state").GetString(), "no auto-connect to an unusable address");
        Assert.Equal("", s.GetProperty("link").GetProperty("tcpHost").GetString());
        Assert.Equal(4102, s.GetProperty("link").GetProperty("tcpPort").GetInt32());
        Assert.Equal(8102, s.GetProperty("link").GetProperty("appPort").GetInt32());
    }

    [Test]
    public static async Task The_debug_log_pages_clears_and_can_stop_recording()
    {
        await using var host = await PluginHost.StartAsync();
        await host.PostAsync("connect", """{"kind":"sim"}""");
        JsonElement page = default;
        await Wait.For(() =>
        {
            page = host.GetAsync("debug/log?after=0").GetAwaiter().GetResult().Body;
            return page.GetProperty("entries").EnumerateArray().Any(e => e.GetProperty("kind").GetString() == "Rx");
        }, "received lines in the log");
        Assert.True(page.GetProperty("recordingRx").GetBoolean());
        var entries = page.GetProperty("entries").EnumerateArray().ToList();
        long last = entries[^1].GetProperty("seq").GetInt64();
        Assert.True(entries.Any(e => e.GetProperty("kind").GetString() == "Info"), "an Opened line");

        var (_, newer) = await host.GetAsync($"debug/log?after={last}");
        Assert.True(newer.GetProperty("entries").EnumerateArray().All(e => e.GetProperty("seq").GetInt64() > last), "only newer lines");

        var (code, rec) = await host.PutAsync("debug/record", """{"rx":false}""");
        Assert.Equal(HttpStatusCode.OK, code);
        Assert.False(rec.GetProperty("recordingRx").GetBoolean());
        (code, _) = await host.SendAsync(HttpMethod.Delete, "debug/log");
        Assert.Equal(HttpStatusCode.OK, code);
        await Task.Delay(200);
        var (_, quiet) = await host.GetAsync("debug/log?after=0");
        Assert.False(quiet.GetProperty("entries").EnumerateArray().Any(e => e.GetProperty("kind").GetString() == "Rx"), "no received lines while recording is off");

        await host.PostAsync("setting", """{"tag":"SF","value":2}""");
        var (_, sent) = await host.GetAsync("debug/log?after=0");
        Assert.True(sent.GetProperty("entries").EnumerateArray().Any(e => e.GetProperty("kind").GetString() == "Tx" && e.GetProperty("text").GetString() == "SF2"), "the sent command is logged");
    }

    [Test]
    public static async Task Requests_before_the_plugin_has_started_get_a_clear_answer()
    {
        await using var host = await PluginHost.StartAsync(initialize: false);
        var (code, body) = await host.GetAsync("status");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, code);
        Assert.Equal("starting", body.GetProperty("kind").GetString());
        (code, _) = await host.GetAsync("prefs");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, code);
    }

    [Test]
    public static async Task The_plugin_reaches_the_app_end_to_end_through_its_endpoints()
    {
        await using var app = await FakeMeterApp.StartAsync();
        await using var host = await PluginHost.StartAsync();
        await host.PostAsync("connect", $$"""{"kind":"app","appPort":{{app.Port}}}""");
        JsonElement s = default;
        await Wait.For(() =>
        {
            s = host.StatusAsync().GetAwaiter().GetResult();
            return s.GetProperty("frames").GetInt64() > 0;
        }, "readings through the app");
        Assert.Equal("GM-102 app", s.GetProperty("port").GetString());
        Assert.Near(100.0, s.GetProperty("reading").GetProperty("forward").GetDouble());
        Assert.Near(1.5, s.GetProperty("reading").GetProperty("swr").GetDouble(), 0.01);
        var (code, _) = await host.PostAsync("setting", """{"tag":"PT","value":1}""");
        Assert.Equal(HttpStatusCode.OK, code);
        Assert.Equal(1, app.Sent.Count, "commands the app was asked to send");
        Assert.Equal("PT1|", app.Sent[0], "what the app was asked to send");
    }

    [Test]
    public static async Task Shutdown_and_a_second_start_are_clean()
    {
        var plugin = new Gm102Plugin();
        var context = new FakePluginContext();
        await plugin.InitializeAsync(context, default);
        Assert.NotNull(plugin.Hub);
        await plugin.Hub!.ConnectAsync(plugin.Hub.Validate("sim", null, null, null), default);
        await plugin.ShutdownAsync(default);
        Assert.Null(plugin.Hub);
        await plugin.ShutdownAsync(default); // harmless twice
        await plugin.InitializeAsync(context, default);
        await Wait.For(() => plugin.Hub!.Snapshot.FrameCount > 0, "readings after re-enable");
        await plugin.ShutdownAsync(default);
    }
}
