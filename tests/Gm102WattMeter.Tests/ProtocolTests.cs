// SPDX-License-Identifier: GPL-2.0-or-later
// The same checks the GM-102 Watt Meter desktop app runs on the shared protocol code.
using System.Text;
using GM102.Core;
using GM102.Protocol;

namespace Gm102WattMeter.Tests;

public static class ProtocolTests
{
    private const string Sample = "PF0100.0PR0004.0MT1SF1SR0PI0PT1HP1HT04SS10DE1MS0";
    private const string Other = "PF0050.0PR0000.0MT0SF1SR0PI0PT0HP0HT00SS00DE0MS0";

    [Test]
    public static void Parser_reads_every_field()
    {
        Assert.Equal(Gm102Parser.FrameLength, Sample.Length);
        var s = Gm102Parser.Parse(Sample);
        Assert.Equal(100.0, s.ForwardWatts);
        Assert.Equal(4.0, s.ReflectedWatts);
        Assert.Equal(MeterType.BarGraphs, s.MeterType);
        Assert.Equal(MeterScale.Mid, s.ForwardScale);
        Assert.Equal(MeterScale.Low, s.ReflectedScale);
        Assert.Equal(AnalogReading.Forward, s.AnalogReading);
        Assert.Equal(PowerMode.PeakHold, s.PowerMode);
        Assert.Equal(PeakHoldType.Firmware, s.PeakHoldType);
        Assert.Equal(500, s.PeakHoldTimeoutMs);
        Assert.Equal(10, s.ScreenSaverSeconds);
        Assert.Equal(ScreenSaverWake.TouchOnly, s.ScreenSaverWake);
        Assert.Equal(ScaleRange.Standard, s.ScaleRange);
        Assert.Equal(200, s.ForwardFullScaleWatts);
        Assert.Equal(20, s.ReflectedFullScaleWatts);
    }

    [Test]
    public static void Parser_accepts_space_padded_power_and_a_line_ending()
    {
        // This is how a real meter sends it (seen in a user's diagnostics).
        var s = Gm102Parser.Parse("PF  12.5PR   0.3MT0SF0SR0PI1PT0HP0HT00SS00DE0MS1\r\n");
        Assert.Equal(12.5, s.ForwardWatts);
        Assert.Equal(0.3, s.ReflectedWatts);
        Assert.Equal(ScaleRange.Alternate, s.ScaleRange);
        Assert.Equal(10, s.ForwardFullScaleWatts);
        Assert.Equal(100, s.PeakHoldTimeoutMs);
    }

    [Test]
    public static void Parser_rejects_bad_frames()
    {
        string[] bad =
        [
            "PF0100.0PR0004.0MT3SF1SR0PI0PT1HP1HT04SS10DE1MS0", // MT out of range
            "PF0100.0PR0004.0MT1SF3SR0PI0PT1HP1HT04SS10DE1MS0", // SF out of range
            "PF0100.0PR0004.0MT1SF1SR0PI0PT1HP1HT20SS10DE1MS0", // HT > 19
            "PF0100.0PR0004.0MT1SF1SR0PI0PT1HP1HT04SS16DE1MS0", // SS > 15
            "PF01x0.0PR0004.0MT1SF1SR0PI0PT1HP1HT04SS10DE1MS0", // bad number
            "PX0100.0PR0004.0MT1SF1SR0PI0PT1HP1HT04SS10DE1MS0", // bad tag
            "PF0100.0PR0004.0MT1SF1SR0PI0PT1HP1HT04SS10DE1",    // short
            "",
        ];
        foreach (string frame in bad) Assert.False(Gm102Parser.TryParse(frame, out _), $"accepted '{frame}'");
    }

    [Test]
    public static void Parser_accepts_the_digital_face_and_round_trips()
    {
        Assert.Equal(MeterType.Digital, Gm102Parser.Parse("PF0100.0PR0004.0MT2SF1SR0PI0PT1HP1HT04SS10DE1MS0").MeterType);
        Assert.Equal(Sample, Gm102Formatter.Format(Gm102Parser.Parse(Sample)));
    }

    [Test]
    public static void Frame_reader_splits_frames_with_any_separator()
    {
        foreach (string sep in new[] { "", "\r\n", "\n" })
        {
            var r = new Gm102FrameReader();
            var got = r.Push(Encoding.ASCII.GetBytes(Sample + sep + Other + sep));
            Assert.Sequence([100.0, 50.0], got.Select(s => s.ForwardWatts), $"separator '{TrafficLog.Escape(Encoding.ASCII.GetBytes(sep))}'");
        }
    }

    [Test]
    public static void Frame_reader_handles_one_byte_at_a_time_and_startup_junk()
    {
        var r = new Gm102FrameReader();
        var bytes = Encoding.ASCII.GetBytes("ESP-ROM:esp32s3\r\nMS0" + Sample + "\r\n" + Other);
        var got = new List<Gm102Status>();
        foreach (byte b in bytes) got.AddRange(r.Push([b]));
        Assert.Equal(2, got.Count);
        Assert.True(r.DiscardedBytes > 0);
    }

    [Test]
    public static void Frame_reader_skips_a_false_start_and_stays_bounded_on_noise()
    {
        var r = new Gm102FrameReader();
        Assert.Equal(1, r.Push(Encoding.ASCII.GetBytes("PFgarbage" + Sample)).Count);
        for (int i = 0; i < 1000; i++) r.Push(Encoding.ASCII.GetBytes("PFPFPFPFPF xyz "));
        Assert.Equal(1, r.Push(Encoding.ASCII.GetBytes("\r\n" + Sample)).Count);
    }

    [Test]
    public static void Commands_match_the_manual()
    {
        Assert.Equal("MT1", Gm102Commands.MeterType(MeterType.BarGraphs));
        Assert.Equal("SF2", Gm102Commands.ForwardScale(MeterScale.High));
        Assert.Sequence(new byte[] { 0x4D, 0x54, 0x31 }, Gm102Commands.Encode("MT1"));
        Assert.Equal("HT00", Gm102Commands.PeakHoldTimeout(100));
        Assert.Equal("HT19", Gm102Commands.PeakHoldTimeout(2000));
        Assert.Equal("SS00", Gm102Commands.ScreenSaverTimeout(0));
        Assert.Equal("SS15", Gm102Commands.ScreenSaverTimeout(15));
        Assert.Throws<ArgumentOutOfRangeException>(() => Gm102Commands.PeakHoldTimeout(150));
        Assert.Throws<ArgumentOutOfRangeException>(() => Gm102Commands.ScreenSaverTimeout(16));
    }

    [Test]
    public static void TryBuild_accepts_only_what_the_meter_accepts()
    {
        (string Tag, int Value, string Expected)[] good = [("MT", 1, "MT1"), ("SF", 2, "SF2"), ("HT", 2000, "HT19"), ("SS", 5, "SS05"), ("DE", 0, "DE0")];
        foreach (var (tag, value, expected) in good)
        {
            Assert.True(Gm102Commands.TryBuild(tag, value, out var cmd), $"{tag}={value}");
            Assert.Equal(expected, cmd);
        }
        // MS is read-only; the rest are out of range or unknown.
        (string Tag, int Value)[] bad = [("MS", 0), ("MT", 3), ("SF", -1), ("HT", 50), ("XX", 0), ("", 0), ("MT1", 1)];
        foreach (var (tag, value) in bad) Assert.False(Gm102Commands.TryBuild(tag, value, out _), $"{tag}={value}");
    }

    [Test]
    public static void Swr_and_return_loss()
    {
        Assert.Near(1.0, SwrMath.Swr(100, 0)!.Value);
        Assert.Near(1.5, SwrMath.Swr(100, 4)!.Value);       // rho = 0.2
        Assert.Near(2.0, SwrMath.Swr(100, 11.1111)!.Value); // rho = 1/3
        Assert.Null(SwrMath.Swr(0, 0), "SWR with no forward power");
        Assert.Equal(SwrMath.MaxSwr, SwrMath.Swr(10, 10)!.Value);
        Assert.Near(20.0, SwrMath.ReturnLossDb(100, 1)!.Value);
    }
}

public static class TrafficLogTests
{
    private static byte[] B(string s) => Encoding.ASCII.GetBytes(s);

    [Test]
    public static void Received_bytes_arriving_in_pieces_become_one_line_per_status_string()
    {
        var log = new TrafficLog();
        foreach (string piece in new[] { "P", "F", " ", "  0.0PR   0.1MT0", "SF1SR", "2PI0PT0HP1HT03S", "S03DE0", "M", "S0\r\n", "PF   1" })
            log.Rx(B(piece));
        var lines = log.Since(0);
        Assert.Equal(1, lines.Count);
        Assert.Equal(@"PF   0.0PR   0.1MT0SF1SR2PI0PT0HP1HT03SS03DE0MS0\r\n", lines[0].Text);
        Assert.Equal(TrafficKind.Rx, lines[0].Kind);
    }

    [Test]
    public static void A_sent_command_flushes_the_partial_received_line_first()
    {
        var log = new TrafficLog();
        log.Rx(B("PF   1"));
        log.Tx(B("MT1"));
        var lines = log.Since(0);
        Assert.Sequence(["PF   1", "MT1"], lines.Select(l => l.Text));
        Assert.Sequence([TrafficKind.Rx, TrafficKind.Tx], lines.Select(l => l.Kind));
    }

    [Test]
    public static void The_log_is_bounded_and_since_returns_only_newer_lines()
    {
        var log = new TrafficLog(capacity: 50, eventCapacity: 10);
        log.Info("Opened");
        for (int i = 0; i < 500; i++) log.Rx(B($"line {i}\r\n"));
        Assert.Equal(50, log.Count);
        var all = log.Since(0);
        Assert.False(all.Any(l => l.Kind == TrafficKind.Info), "the old event should have scrolled out of the main list");
        log.Rx(B("b\n"));
        var next = log.Since(all[^1].Seq);
        Assert.Equal(1, next.Count);
        Assert.Equal(@"b\n", next[0].Text);
        Assert.Equal(0, log.Since(next[0].Seq).Count);
    }

    [Test]
    public static void Nothing_is_recorded_while_receive_logging_is_off()
    {
        var log = new TrafficLog { RecordRx = false };
        log.Rx(B("PF\r\n"));
        Assert.Equal(0, log.Since(0).Count);
    }
}
