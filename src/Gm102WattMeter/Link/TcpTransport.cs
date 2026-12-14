// SPDX-License-Identifier: GPL-2.0-or-later
using System.Net.Sockets;
using GM102.Core;

namespace KQ4WLR.Gm102WattMeter.Link;

/// <summary>
/// The meter's serial stream carried over TCP by a serial-to-network server
/// (ser2net, socat, a serial device server). The bytes are the same ones the
/// meter sends on USB, so the same frame reader and commands apply.
/// </summary>
internal sealed class TcpTransport(string host, int port) : IMeterTransport
{
    internal static readonly TimeSpan ConnectTimeout = TimeSpan.FromSeconds(5);
    internal static TimeSpan SilenceTimeout { get; set; } = TimeSpan.FromSeconds(10);

    private TcpClient? _client;
    private NetworkStream? _stream;

    public string Name => host.Contains(':') ? $"[{host}]:{port}" : $"{host}:{port}";

    public async Task OpenAsync(CancellationToken ct)
    {
        var address = await LocalAddress.ResolveAsync(host, ct).ConfigureAwait(false);
        var client = new TcpClient(address.AddressFamily) { NoDelay = true };
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(ConnectTimeout);
            await client.ConnectAsync(address, port, timeout.Token).ConfigureAwait(false);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            client.Dispose();
            throw new LinkException($"{Name} didn't answer. Check the address, the port, and that the serial server is running.");
        }
        catch (SocketException ex)
        {
            client.Dispose();
            throw new LinkException(ex.SocketErrorCode == SocketError.ConnectionRefused
                ? $"Nothing is listening at {Name}. Check the port and that the serial server is running."
                : $"Couldn't connect to {Name}: {ex.Message}");
        }
        catch
        {
            client.Dispose();
            throw;
        }
        _client = client;
        _stream = client.GetStream();
    }

    public async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken ct)
    {
        var stream = _stream ?? throw new InvalidOperationException("Not connected.");
        // A meter sends about 30 status strings a second. A long silence usually means the
        // server lost the meter or the link died without closing, so reconnect to find out.
        using var silence = CancellationTokenSource.CreateLinkedTokenSource(ct);
        silence.CancelAfter(SilenceTimeout);
        try
        {
            return await stream.ReadAsync(buffer, silence.Token).ConfigureAwait(false);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new LinkException($"No data from {Name} for {SilenceTimeout.TotalSeconds:0} seconds. Check that the meter is on and plugged in to the serial server.");
        }
    }

    public async ValueTask WriteAsync(ReadOnlyMemory<byte> data, CancellationToken ct)
    {
        var stream = _stream ?? throw new InvalidOperationException("Not connected.");
        await stream.WriteAsync(data, ct).ConfigureAwait(false);
        await stream.FlushAsync(ct).ConfigureAwait(false);
    }

    public ValueTask DisposeAsync()
    {
        _stream?.Dispose();
        _client?.Dispose();
        _stream = null;
        _client = null;
        return ValueTask.CompletedTask;
    }
}
