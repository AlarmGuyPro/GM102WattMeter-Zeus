// SPDX-License-Identifier: GPL-2.0-or-later
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using GM102.Core;
using GM102.Protocol;

namespace KQ4WLR.Gm102WattMeter.Link;

/// <summary>
/// Reads the meter through the GM-102 Watt Meter desktop app on this computer.
/// The app owns the USB serial port and already serves its readings on a local
/// HTTP port (127.0.0.1 only); this transport follows that stream and hands the
/// meter's raw status strings on, so the rest of the plugin works exactly as it
/// does with a direct byte stream. Settings are sent through the app as well.
/// </summary>
/// <remarks>
/// Uses two endpoints of the app (0.9.0 beta 3 and later): the Server-Sent
/// Events stream of status objects, and the endpoint that sends text to the
/// meter. The app refuses any Host other than 127.0.0.1 or localhost, so this
/// transport is deliberately fixed to this computer.
/// </remarks>
internal sealed class AppLinkTransport(int port, HttpMessageHandler? handler = null) : IMeterTransport
{
    /// <summary>The app sends an event at least once a second; this long without one means it has hung or gone.</summary>
    internal static readonly TimeSpan SilenceTimeout = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(4);
    private const int MaxLineBytes = 8 * 1024;

    private HttpClient? _http;
    private HttpResponseMessage? _response;
    private Stream? _stream;
    private readonly byte[] _chunk = new byte[2048];
    private int _chunkPos, _chunkLen;
    private readonly MemoryStream _line = new(512);
    private byte[] _pending = [];
    private int _pendingPos;
    private long _lastFrames = -1;

    public const string DisplayName = "GM-102 app";

    public string Name => DisplayName;

    private string BaseAddress => $"http://127.0.0.1:{port}";

    private string NotTheApp => $"The program on port {port} isn't the GM-102 Watt Meter app. Check the port.";

    public async Task OpenAsync(CancellationToken ct)
    {
        // Loopback only: never through a system proxy, and never follow a redirect elsewhere.
        _http = new HttpClient(handler ?? new SocketsHttpHandler
        {
            UseProxy = false,
            AllowAutoRedirect = false,
            ConnectTimeout = RequestTimeout,
        }, disposeHandler: handler is null) { Timeout = Timeout.InfiniteTimeSpan };

        using var request = new HttpRequestMessage(HttpMethod.Get, $"{BaseAddress}/api/stream");
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("text/event-stream"));
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(RequestTimeout);
        HttpResponseMessage response;
        try
        {
            response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeout.Token).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is HttpRequestException || (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            throw new LinkException(
                $"The GM-102 Watt Meter app isn't answering on port {port}. Start the app with the option --http-port {port}, or change the port here to match.");
        }
        _response = response;
        if (!response.IsSuccessStatusCode ||
            response.Content.Headers.ContentType?.MediaType != "text/event-stream")
            throw new LinkException(NotTheApp);
        _stream = await response.Content.ReadAsStreamAsync(ct).ConfigureAwait(false);

        // Wait for the app's first status before reporting the link as open, so "the app
        // isn't connected to the meter" is reported as that and not as a connection.
        while (true)
        {
            string? line = await ReadLineAsync(ct).ConfigureAwait(false);
            if (line is null) throw new LinkException(NotTheApp);
            if (!line.StartsWith("data:", StringComparison.Ordinal)) continue;
            OnEvent(line.AsMemory(5));
            return;
        }
    }

    public async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken ct)
    {
        while (true)
        {
            if (_pendingPos < _pending.Length)
            {
                int n = Math.Min(buffer.Length, _pending.Length - _pendingPos);
                _pending.AsMemory(_pendingPos, n).CopyTo(buffer);
                _pendingPos += n;
                return n;
            }
            string? line = await ReadLineAsync(ct).ConfigureAwait(false);
            if (line is null) return 0; // the app closed
            if (line.StartsWith("data:", StringComparison.Ordinal)) OnEvent(line.AsMemory(5));
        }
    }

    /// <summary>Turns one status object from the app into the meter's raw status string, when there is a new one.</summary>
    private void OnEvent(ReadOnlyMemory<char> json)
    {
        string? state, raw, error;
        long frames;
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) throw new LinkException(NotTheApp);
            state = Text(root, "state");
            raw = Text(root, "lastRawFrame");
            error = Text(root, "error");
            frames = root.TryGetProperty("frames", out var f) && f.TryGetInt64(out long count) ? count : -1;
        }
        catch (JsonException) { throw new LinkException(NotTheApp); }

        switch (state)
        {
            case "Connected":
                if (frames != _lastFrames && raw is { Length: Gm102Parser.FrameLength } && IsPrintable(raw))
                {
                    _lastFrames = frames;
                    _pending = Encoding.ASCII.GetBytes(raw + "\r\n");
                    _pendingPos = 0;
                }
                break;
            case "Disconnected":
                throw new LinkException("The GM-102 Watt Meter app is running but isn't connected to the meter. Connect to the meter in the app.");
            case "Error":
                throw new LinkException(error is { Length: > 0 and <= 200 }
                    ? $"The GM-102 Watt Meter app can't open the meter's port: {error}"
                    : "The GM-102 Watt Meter app can't open the meter's port.");
            case "Connecting" or "Stale":
                break; // nothing new; a silent meter shows up as "no data" here too
            default:
                throw new LinkException(NotTheApp);
        }
    }

    private static string? Text(JsonElement root, string name) =>
        root.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static bool IsPrintable(string s)
    {
        foreach (char ch in s)
            if (ch < 0x20 || ch > 0x7E) return false;
        return true;
    }

    /// <summary>Reads one line of the event stream, or null when the stream ends. Lines are capped in length.</summary>
    private async ValueTask<string?> ReadLineAsync(CancellationToken ct)
    {
        var stream = _stream ?? throw new InvalidOperationException("Not connected.");
        _line.SetLength(0);
        using var silence = CancellationTokenSource.CreateLinkedTokenSource(ct);
        silence.CancelAfter(SilenceTimeout);
        while (true)
        {
            if (_chunkPos >= _chunkLen)
            {
                try
                {
                    _chunkLen = await stream.ReadAsync(_chunk, silence.Token).ConfigureAwait(false);
                }
                catch (OperationCanceledException) when (!ct.IsCancellationRequested)
                {
                    throw new LinkException("The GM-102 Watt Meter app has stopped responding.");
                }
                _chunkPos = 0;
                if (_chunkLen == 0) return null;
            }
            byte b = _chunk[_chunkPos++];
            if (b == (byte)'\n')
            {
                int length = (int)_line.Length;
                var bytes = _line.GetBuffer().AsSpan(0, length);
                if (length > 0 && bytes[^1] == (byte)'\r') bytes = bytes[..^1];
                return Encoding.UTF8.GetString(bytes);
            }
            if (_line.Length >= MaxLineBytes) throw new LinkException(NotTheApp);
            _line.WriteByte(b);
        }
    }

    public async ValueTask WriteAsync(ReadOnlyMemory<byte> data, CancellationToken ct)
    {
        var http = _http ?? throw new InvalidOperationException("Not connected.");
        string text = Encoding.ASCII.GetString(data.Span);
        using var request = new HttpRequestMessage(HttpMethod.Post, $"{BaseAddress}/api/debug/send");
        // The app only accepts writes that carry this header (a web page can't add it).
        request.Headers.Add("X-GM102", "1");
        request.Content = new StringContent(JsonSerializer.Serialize(new SendBody(text, "")), Encoding.UTF8, "application/json");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(RequestTimeout);
        try
        {
            using var response = await http.SendAsync(request, timeout.Token).ConfigureAwait(false);
            if (!response.IsSuccessStatusCode)
                throw new LinkException($"The GM-102 Watt Meter app didn't send the setting to the meter (HTTP {(int)response.StatusCode}). Check that the app is connected to the meter.");
        }
        catch (Exception ex) when (ex is HttpRequestException || (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            throw new LinkException("The GM-102 Watt Meter app didn't answer.");
        }
    }

    private sealed record SendBody(
        [property: System.Text.Json.Serialization.JsonPropertyName("text")] string Text,
        [property: System.Text.Json.Serialization.JsonPropertyName("ending")] string Ending);

    public ValueTask DisposeAsync()
    {
        _stream?.Dispose();
        _response?.Dispose();
        _http?.Dispose();
        _stream = null;
        _response = null;
        _http = null;
        return ValueTask.CompletedTask;
    }
}
