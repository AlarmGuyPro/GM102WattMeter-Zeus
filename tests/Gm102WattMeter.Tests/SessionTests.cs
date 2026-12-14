// SPDX-License-Identifier: GPL-2.0-or-later
using System.Net;
using System.Net.Sockets;
using System.Text;
using GM102.Core;
using KQ4WLR.Gm102WattMeter;
using KQ4WLR.Gm102WattMeter.Link;
using Microsoft.Extensions.Logging.Abstractions;

namespace Gm102WattMeter.Tests;

public static class SimulatorTests
{
    [Test]
    public static async Task The_simulator_produces_readings_and_accepts_a_setting()
    {
        await using var session = new MeterSession(SimulatedTransport.PortName, () => new SimulatedTransport());
        session.Start();
        await Wait.For(() => session.Snapshot.FrameCount > 3, "simulated readings");
        var snap = session.Snapshot;
        Assert.Equal(ConnectionState.Connected, snap.State);
        Assert.NotNull(snap.Status);
        Assert.Equal(48, snap.LastRawFrame!.Length, "raw status string length");

        await session.SendAsync("MT1");
        await Wait.For(() => (int)session.Snapshot.Status!.MeterType == 1, "the meter face to change");
    }

    [Test]
    public static async Task The_high_swr_simulator_reaches_a_high_swr()
    {
        await using var session = new MeterSession(SimulatedTransport.HighSwrPortName, () => new SimulatedTransport(highSwr: true));
        session.Start();
        double worst = 0;
        session.Changed += s => { if (s.Status?.Swr is { } swr && swr > worst) worst = swr; };
        await Wait.For(() => worst >= 3.0, "an SWR of 3 or more", seconds: 25);
    }
}

public static class LocalAddressTests
{
    [Test]
    public static void Private_and_loopback_addresses_are_local()
    {
        foreach (string ip in new[] { "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.254", "192.168.1.50", "169.254.10.10", "::1", "fe80::1", "fd12:3456::1", "::ffff:192.168.1.5" })
            Assert.True(LocalAddress.IsLocal(IPAddress.Parse(ip)), $"{ip} should be local");
    }

    [Test]
    public static void Public_addresses_are_not_local()
    {
        foreach (string ip in new[] { "8.8.8.8", "172.15.0.1", "172.32.0.1", "192.169.1.1", "100.64.0.1", "0.0.0.0", "2001:4860:4860::8888", "::ffff:8.8.8.8", "224.0.0.1", "255.255.255.255" })
            Assert.False(LocalAddress.IsLocal(IPAddress.Parse(ip)), $"{ip} should not be local");
    }

    [Test]
    public static void Hosts_are_normalized_and_bad_input_is_explained()
    {
        Assert.True(LocalAddress.TryNormalizeHost("  192.168.1.20 ", out string host, out _));
        Assert.Equal("192.168.1.20", host);
        Assert.True(LocalAddress.TryNormalizeHost("Shack-Pi.local", out host, out _));
        Assert.Equal("shack-pi.local", host);
        Assert.True(LocalAddress.TryNormalizeHost("[fe80::1]", out host, out _));
        Assert.Equal("fe80::1", host);

        foreach (string bad in new[] { "", "   ", "tcp://192.168.1.20", "192.168.1.20:4102", "host/path", "user@host", "a b", "host?x", "bad_name!", new string('a', 300) })
        {
            Assert.False(LocalAddress.TryNormalizeHost(bad, out _, out string? error), $"\"{bad}\" should be refused");
            Assert.True(!string.IsNullOrEmpty(error), "an explanation");
        }
    }

    [Test]
    public static void Ports_outside_the_range_are_refused()
    {
        Assert.True(LocalAddress.IsValidPort(1));
        Assert.True(LocalAddress.IsValidPort(65535));
        Assert.False(LocalAddress.IsValidPort(0));
        Assert.False(LocalAddress.IsValidPort(65536));
        Assert.False(LocalAddress.IsValidPort(-1));
    }

    [Test]
    public static async Task A_public_address_is_refused_before_any_connection()
    {
        var ex = await Assert.ThrowsAsync<LinkException>(() => LocalAddress.ResolveAsync("8.8.8.8", default));
        Assert.Contains("local network", ex.Message);
        await using var transport = new TcpTransport("8.8.8.8", 80);
        await Assert.ThrowsAsync<LinkException>(() => transport.OpenAsync(default));
    }

    [Test]
    public static void The_hub_refuses_a_public_address_when_it_is_entered()
    {
        var hub = new MeterHub(new MemorySettings(), NullLogger.Instance);
        var ex = Assert.Throws<MeterRequestException>(() => hub.Validate("tcp", null, "8.8.8.8", 4102));
        Assert.Equal(400, ex.StatusCode);
        Assert.Throws<MeterRequestException>(() => hub.Validate("tcp", null, "", 4102));
        Assert.Throws<MeterRequestException>(() => hub.Validate("tcp", null, "192.168.1.9", 0));
        Assert.Throws<MeterRequestException>(() => hub.Validate("app", 70000, null, null));
        Assert.Throws<MeterRequestException>(() => hub.Validate("usb", null, null, null));
        Assert.Throws<MeterRequestException>(() => hub.Validate(null, null, null, null));
        var ok = hub.Validate("tcp", null, " 192.168.1.9 ", 7000);
        Assert.Equal("192.168.1.9", ok.TcpHost);
        Assert.Equal(7000, ok.TcpPort);
    }
}

/// <summary>A serial-to-network server stand-in on the loopback address.</summary>
public sealed class FakeSerialServer : IAsyncDisposable
{
    public const string Frame = "PF 100.0PR   4.0MT0SF1SR1PI0PT0HP0HT04SS05DE0MS0";
    private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
    private readonly CancellationTokenSource _cts = new();
    private readonly Task _loop;
    private readonly StringBuilder _received = new();

    public int Port { get; }
    /// <summary>When false the server accepts the connection but sends nothing.</summary>
    public bool Sending { get; set; } = true;
    public string Received { get { lock (_received) return _received.ToString(); } }

    public FakeSerialServer()
    {
        _listener.Start();
        Port = ((IPEndPoint)_listener.LocalEndpoint).Port;
        _loop = Task.Run(AcceptAsync);
    }

    private async Task AcceptAsync()
    {
        try
        {
            while (!_cts.IsCancellationRequested)
            {
                var client = await _listener.AcceptTcpClientAsync(_cts.Token);
                _ = Task.Run(() => ServeAsync(client));
            }
        }
        catch (OperationCanceledException) { }
        catch (SocketException) { }
    }

    private async Task ServeAsync(TcpClient client)
    {
        using (client)
        {
            try
            {
                var stream = client.GetStream();
                var reading = Task.Run(async () =>
                {
                    var buffer = new byte[64];
                    int n;
                    while ((n = await stream.ReadAsync(buffer, _cts.Token)) > 0)
                        lock (_received) _received.Append(Encoding.ASCII.GetString(buffer, 0, n));
                });
                byte[] frame = Encoding.ASCII.GetBytes(Frame + "\r\n");
                while (!_cts.IsCancellationRequested)
                {
                    if (Sending) await stream.WriteAsync(frame, _cts.Token);
                    await Task.Delay(30, _cts.Token);
                }
                await reading;
            }
            catch (Exception ex) when (ex is OperationCanceledException or IOException or SocketException) { }
        }
    }

    public async ValueTask DisposeAsync()
    {
        _cts.Cancel();
        _listener.Stop();
        try { await _loop; } catch { /* stopping */ }
        _cts.Dispose();
    }

    /// <summary>A loopback port with nothing listening on it.</summary>
    public static int FreePort()
    {
        var probe = new TcpListener(IPAddress.Loopback, 0);
        probe.Start();
        int port = ((IPEndPoint)probe.LocalEndpoint).Port;
        probe.Stop();
        return port;
    }
}

public static class TcpTransportTests
{
    [Test]
    public static async Task Readings_arrive_over_tcp_and_a_setting_is_sent_as_the_bare_command()
    {
        await using var server = new FakeSerialServer();
        await using var session = new MeterSession("tcp", () => new TcpTransport("127.0.0.1", server.Port));
        session.Start();
        await Wait.For(() => session.Snapshot.FrameCount > 2, "readings over TCP");
        var snap = session.Snapshot;
        Assert.Equal($"127.0.0.1:{server.Port}", snap.PortName);
        Assert.Near(100.0, snap.Status!.ForwardWatts);
        Assert.Near(4.0, snap.Status.ReflectedWatts);
        Assert.Near(1.5, snap.Status.Swr!.Value, 0.01, "SWR");
        Assert.Equal(FakeSerialServer.Frame, snap.LastRawFrame);

        await session.SendAsync("SF2");
        await Wait.For(() => server.Received.Length >= 3, "the command to reach the server");
        Assert.Equal("SF2", server.Received, "bytes sent (no line ending)");
    }

    [Test]
    public static async Task Nothing_listening_is_reported_in_plain_words()
    {
        int port = FakeSerialServer.FreePort();
        await using var session = new MeterSession("tcp", () => new TcpTransport("127.0.0.1", port));
        session.Start();
        await Wait.For(() => session.Snapshot.State == ConnectionState.Error, "the error");
        Assert.Contains("Nothing is listening", session.Snapshot.Error);
        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() => session.SendAsync("MT1"));
        Assert.Contains("isn't connected", ex.Message);
    }

    [Test]
    public static async Task A_silent_server_is_reported_and_the_session_retries()
    {
        var before = TcpTransport.SilenceTimeout;
        TcpTransport.SilenceTimeout = TimeSpan.FromMilliseconds(300);
        try
        {
            await using var server = new FakeSerialServer { Sending = false };
            await using var session = new MeterSession("tcp", () => new TcpTransport("localhost", server.Port));
            session.Start();
            await Wait.For(() => session.Snapshot.State == ConnectionState.Error, "the silence to be noticed");
            Assert.Contains("No data from", session.Snapshot.Error);
            server.Sending = true;
            await Wait.For(() => session.Snapshot.FrameCount > 0, "readings after the retry");
            Assert.Equal(ConnectionState.Connected, session.Snapshot.State);
            Assert.Null(session.Snapshot.Error, "error after recovery");
        }
        finally { TcpTransport.SilenceTimeout = before; }
    }
}
