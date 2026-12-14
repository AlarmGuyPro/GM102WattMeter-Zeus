// SPDX-License-Identifier: GPL-2.0-or-later
using System.Text.Json;
using GM102.Core;
using KQ4WLR.Gm102WattMeter.Link;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace Gm102WattMeter.Tests;

/// <summary>
/// Stands in for the GM-102 Watt Meter desktop app's local HTTP API: the same
/// Host and X-GM102 checks, the same event stream shape, and the same send
/// endpoint as the app at 0.9.0 beta 3.
/// </summary>
public sealed class FakeMeterApp : IAsyncDisposable
{
    private readonly WebApplication _app;
    private long _frames;

    public int Port { get; }
    public string State { get; set; } = "Connected";
    public string? Error { get; set; }
    public string Raw { get; set; } = FakeSerialServer.Frame;
    /// <summary>When false the frame counter stops, as it does when the meter goes quiet.</summary>
    public bool Counting { get; set; } = true;
    /// <summary>Serve a web page in place of the event stream, like some other program on the port.</summary>
    public bool Impostor { get; set; }
    public List<string> Sent { get; } = [];
    public List<string> Hosts { get; } = [];
    public int SendStatus { get; set; } = 204;

    private FakeMeterApp(WebApplication app, int port)
    {
        _app = app;
        Port = port;
    }

    public static async Task<FakeMeterApp> StartAsync()
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        var app = builder.Build();
        FakeMeterApp? self = null;

        app.Use(async (ctx, next) =>
        {
            lock (self!.Hosts) self.Hosts.Add(ctx.Request.Host.Host);
            if (ctx.Request.Host.Host is not ("127.0.0.1" or "localhost")) { ctx.Response.StatusCode = 403; return; }
            if (HttpMethods.IsPost(ctx.Request.Method) && !ctx.Request.Headers.ContainsKey("X-GM102")) { ctx.Response.StatusCode = 403; return; }
            await next();
        });

        app.MapGet("/api/stream", async (HttpContext ctx) =>
        {
            var ct = ctx.RequestAborted;
            if (self!.Impostor)
            {
                ctx.Response.ContentType = "text/html";
                await ctx.Response.WriteAsync("<html>hello</html>", ct);
                return;
            }
            ctx.Response.Headers.ContentType = "text/event-stream";
            try
            {
                while (!ct.IsCancellationRequested)
                {
                    if (self.Counting && self.State == "Connected") Interlocked.Increment(ref self._frames);
                    string json = JsonSerializer.Serialize(new
                    {
                        state = self.State,
                        port = "COM13",
                        error = self.Error,
                        frames = Interlocked.Read(ref self._frames),
                        lastRawFrame = self.State == "Disconnected" ? null : self.Raw,
                    });
                    await ctx.Response.WriteAsync($"data: {json}\n\n", ct);
                    await ctx.Response.Body.FlushAsync(ct);
                    await Task.Delay(40, ct);
                }
            }
            catch (OperationCanceledException) { }
        });

        app.MapPost("/api/debug/send", async (HttpContext ctx) =>
        {
            using var doc = await JsonDocument.ParseAsync(ctx.Request.Body);
            string text = doc.RootElement.GetProperty("text").GetString() ?? "";
            string ending = doc.RootElement.GetProperty("ending").GetString() ?? "";
            lock (self!.Sent) self.Sent.Add(text + "|" + ending);
            ctx.Response.StatusCode = self.SendStatus;
        });

        await app.StartAsync();
        int port = new Uri(app.Urls.First()).Port;
        return self = new FakeMeterApp(app, port);
    }

    public async ValueTask DisposeAsync()
    {
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(2));
        try { await _app.StopAsync(cts.Token); } catch (OperationCanceledException) { }
        await _app.DisposeAsync();
    }
}

public static class AppLinkTests
{
    [Test]
    public static async Task Readings_arrive_through_the_app_and_a_setting_goes_back_through_it()
    {
        await using var app = await FakeMeterApp.StartAsync();
        await using var session = new MeterSession("app", () => new AppLinkTransport(app.Port));
        session.Start();
        await Wait.For(() => session.Snapshot.FrameCount > 2, "readings through the app");
        var snap = session.Snapshot;
        Assert.Equal(ConnectionState.Connected, snap.State);
        Assert.Equal("GM-102 app", snap.PortName);
        Assert.Near(100.0, snap.Status!.ForwardWatts);
        Assert.Equal(FakeSerialServer.Frame, snap.LastRawFrame);
        Assert.Equal(0L, snap.DiscardedBytes, "discarded bytes");

        await session.SendAsync("MT1");
        Assert.Sequence(["MT1|"], app.Sent, "what the app was asked to send");
        lock (app.Hosts) Assert.True(app.Hosts.All(h => h == "127.0.0.1"), "every request used the Host the app accepts");
    }

    [Test]
    public static async Task A_changed_reading_is_passed_on()
    {
        await using var app = await FakeMeterApp.StartAsync();
        await using var session = new MeterSession("app", () => new AppLinkTransport(app.Port));
        session.Start();
        await Wait.For(() => session.Snapshot.FrameCount > 0, "the first reading");
        app.Raw = "PF  50.0PR   0.0MT1SF1SR1PI0PT0HP0HT04SS05DE0MS0";
        await Wait.For(() => session.Snapshot.Status is { ForwardWatts: 50.0 }, "the new reading");
        Assert.Equal(1, (int)session.Snapshot.Status!.MeterType);
    }

    [Test]
    public static async Task The_same_status_is_not_counted_twice_so_a_quiet_meter_goes_stale()
    {
        await using var app = await FakeMeterApp.StartAsync();
        await using var session = new MeterSession("app", () => new AppLinkTransport(app.Port));
        session.Start();
        await Wait.For(() => session.Snapshot.FrameCount > 0, "the first reading");
        app.Counting = false;
        await Task.Delay(200);
        long count = session.Snapshot.FrameCount;
        await Task.Delay(400);
        Assert.Equal(count, session.Snapshot.FrameCount, "readings while the app's counter stands still");
        await Wait.For(() => session.Snapshot.State == ConnectionState.Stale, "the reading to be marked stale");
    }

    [Test]
    public static async Task An_app_that_is_not_connected_to_the_meter_says_so()
    {
        await using var app = await FakeMeterApp.StartAsync();
        app.State = "Disconnected";
        await using var session = new MeterSession("app", () => new AppLinkTransport(app.Port));
        session.Start();
        await Wait.For(() => session.Snapshot.State == ConnectionState.Error, "the error");
        Assert.Contains("isn't connected to the meter", session.Snapshot.Error);

        app.State = "Error";
        app.Error = "COM13 is in use";
        await Wait.For(() => session.Snapshot.Error?.Contains("COM13 is in use") == true, "the app's own error");

        app.State = "Connected";
        await Wait.For(() => session.Snapshot.FrameCount > 0, "readings once the app has the meter");
        Assert.Null(session.Snapshot.Error, "error after recovery");
    }

    [Test]
    public static async Task Another_program_on_the_port_is_not_mistaken_for_the_app()
    {
        await using var app = await FakeMeterApp.StartAsync();
        app.Impostor = true;
        await using var transport = new AppLinkTransport(app.Port);
        var ex = await Assert.ThrowsAsync<LinkException>(() => transport.OpenAsync(default));
        Assert.Contains("isn't the GM-102 Watt Meter app", ex.Message);
    }

    [Test]
    public static async Task No_app_running_tells_the_operator_how_to_start_it()
    {
        int port = FakeSerialServer.FreePort();
        await using var transport = new AppLinkTransport(port);
        var ex = await Assert.ThrowsAsync<LinkException>(() => transport.OpenAsync(default));
        Assert.Contains($"--http-port {port}", ex.Message);
    }

    [Test]
    public static async Task A_refused_setting_is_reported()
    {
        await using var app = await FakeMeterApp.StartAsync();
        app.SendStatus = 409;
        await using var session = new MeterSession("app", () => new AppLinkTransport(app.Port));
        session.Start();
        await Wait.For(() => session.Snapshot.FrameCount > 0, "the first reading");
        var ex = await Assert.ThrowsAsync<LinkException>(() => session.SendAsync("MT1"));
        Assert.Contains("HTTP 409", ex.Message);
    }

    [Test]
    public static async Task The_app_closing_is_noticed()
    {
        var app = await FakeMeterApp.StartAsync();
        await using var session = new MeterSession("app", () => new AppLinkTransport(app.Port));
        session.Start();
        await Wait.For(() => session.Snapshot.FrameCount > 0, "the first reading");
        await app.DisposeAsync();
        await Wait.For(() => session.Snapshot.State == ConnectionState.Error, "the lost link");
    }
}
