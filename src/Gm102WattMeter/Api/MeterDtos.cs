// SPDX-License-Identifier: GPL-2.0-or-later
using System.Text.Json.Serialization;
using GM102.Core;

namespace KQ4WLR.Gm102WattMeter.Api;

/// <summary>What the panel shows. The shape matches the GM-102 desktop app's status, so the two panels share their views.</summary>
public sealed record StatusDto(
    string State, string? Port, string? Error, long Frames, DateTimeOffset? LastFrameAt,
    string? LastRawFrame, long DiscardedBytes, ReadingDto? Reading, MeterSettingsDto? Settings,
    LinkDto Link, string Version);

public sealed record ReadingDto(
    double Forward, double Reflected, double Net, double? Swr, double? ReturnLossDb,
    double? PeakForward, int ForwardFullScale, int ReflectedFullScale);

/// <summary>The meter's own settings by protocol tag, in the values the setting endpoint accepts.</summary>
public sealed record MeterSettingsDto(
    [property: JsonPropertyName("MT")] int MT, [property: JsonPropertyName("SF")] int SF,
    [property: JsonPropertyName("SR")] int SR, [property: JsonPropertyName("PI")] int PI,
    [property: JsonPropertyName("PT")] int PT, [property: JsonPropertyName("HP")] int HP,
    [property: JsonPropertyName("HT")] int HT, [property: JsonPropertyName("SS")] int SS,
    [property: JsonPropertyName("DE")] int DE, [property: JsonPropertyName("MS")] int MS);

/// <summary>The saved connection settings, so the panel can show them before connecting.</summary>
public sealed record LinkDto(string Kind, int AppPort, string TcpHost, int TcpPort, bool AutoConnect);

public sealed record ConnectRequest(string? Kind, int? AppPort, string? TcpHost, int? TcpPort);
public sealed record SettingRequest(string? Tag, int? Value);
public sealed record SettingResult(string Sent);
public sealed record RecordRequest(bool? Rx);
public sealed record TrafficPage(IReadOnlyList<TrafficEntryDto> Entries, bool RecordingRx);
public sealed record TrafficEntryDto(long Seq, DateTimeOffset At, string Kind, string Text, string? Hex);
public sealed record ErrorDto(string Error, string Kind);

internal static class Dto
{
    public static StatusDto Status(MeterSnapshot s, LinkConfig link, string version) => new(
        s.State.ToString(), s.PortName, s.Error, s.FrameCount, s.LastFrameAt, s.LastRawFrame, s.DiscardedBytes,
        s.Status is { } st ? new ReadingDto(
            st.ForwardWatts, st.ReflectedWatts, Math.Round(st.NetWatts, 1), Round(st.Swr, 2),
            Round(st.ReturnLossDb, 1), s.PeakForwardWatts,
            st.ForwardFullScaleWatts, st.ReflectedFullScaleWatts) : null,
        s.Status is { } c ? new MeterSettingsDto(
            (int)c.MeterType, (int)c.ForwardScale, (int)c.ReflectedScale, (int)c.AnalogReading,
            (int)c.PowerMode, (int)c.PeakHoldType, c.PeakHoldTimeoutMs, c.ScreenSaverSeconds,
            (int)c.ScreenSaverWake, (int)c.ScaleRange) : null,
        new LinkDto(link.Kind, link.AppPort, link.TcpHost, link.TcpPort, link.AutoConnect),
        version);

    public static TrafficEntryDto Entry(TrafficEntry e) => new(e.Seq, e.At, e.Kind.ToString(), e.Text, e.Hex);

    private static double? Round(double? v, int digits) => v is { } x ? Math.Round(x, digits) : null;
}
