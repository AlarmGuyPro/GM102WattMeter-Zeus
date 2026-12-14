// SPDX-License-Identifier: GPL-2.0-or-later
using System.Net;
using System.Net.Sockets;

namespace KQ4WLR.Gm102WattMeter.Link;

/// <summary>Thrown for a connection target the operator can fix; the message is shown in the panel.</summary>
public sealed class LinkException(string message) : IOException(message);

/// <summary>
/// Checks the address of a serial-over-network server. The plugin only talks to
/// this computer and the local network: every address a name resolves to must be
/// loopback, private or link-local, and the connection is then made to that
/// checked address, not to the name. The plugin's endpoints therefore can't be
/// used to reach hosts on the Internet.
/// </summary>
internal static class LocalAddress
{
    public const int MinPort = 1;
    public const int MaxPort = 65535;

    public static bool TryNormalizeHost(string? input, out string host, out string? error)
    {
        host = "";
        error = null;
        string text = input?.Trim() ?? "";
        if (text.Length == 0) { error = "Enter the server's IP address or name."; return false; }
        if (text.Length > 253) { error = "The address is too long."; return false; }
        if (text.Contains("://", StringComparison.Ordinal)) { error = "Enter just the address, without a prefix such as tcp://."; return false; }
        if (text.IndexOfAny(['/', '\\', '@', '?', '#', ' ', '%']) >= 0) { error = "Enter just an IP address or a name."; return false; }

        string bare = text.Trim('[', ']');
        if (IPAddress.TryParse(bare, out var literal))
        {
            host = literal.ToString();
            return true;
        }
        // A name: letters, digits, hyphens and dots only. The port has its own box.
        if (text.Contains(':')) { error = "Enter the port in the Port box, not in the address."; return false; }
        if (Uri.CheckHostName(text) != UriHostNameType.Dns) { error = "That doesn't look like a valid address."; return false; }
        host = text.ToLowerInvariant();
        return true;
    }

    public static bool IsValidPort(int port) => port is >= MinPort and <= MaxPort;

    /// <summary>Resolves a normalized host and returns one address to connect to, or throws <see cref="LinkException"/>.</summary>
    public static async Task<IPAddress> ResolveAsync(string host, CancellationToken ct)
    {
        IPAddress[] addresses;
        if (IPAddress.TryParse(host, out var literal))
        {
            addresses = [literal];
        }
        else
        {
            try { addresses = await Dns.GetHostAddressesAsync(host, ct).ConfigureAwait(false); }
            catch (SocketException) { throw new LinkException($"Couldn't find \"{host}\" on the network. Try its IP address."); }
        }
        if (addresses.Length == 0) throw new LinkException($"Couldn't find \"{host}\" on the network.");
        foreach (var address in addresses)
        {
            if (!IsLocal(address))
                throw new LinkException($"{address} isn't on this computer or the local network. The meter must be reached locally.");
        }
        // Prefer IPv4: serial servers rarely listen on IPv6.
        return addresses.FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork) ?? addresses[0];
    }

    /// <summary>True for loopback, private (RFC 1918), link-local and IPv6 unique-local addresses.</summary>
    public static bool IsLocal(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        if (IPAddress.IsLoopback(address)) return true;
        if (address.AddressFamily == AddressFamily.InterNetwork)
        {
            Span<byte> b = stackalloc byte[4];
            if (!address.TryWriteBytes(b, out _)) return false;
            return b[0] == 10
                || (b[0] == 172 && b[1] >= 16 && b[1] <= 31)
                || (b[0] == 192 && b[1] == 168)
                || (b[0] == 169 && b[1] == 254);
        }
        if (address.AddressFamily == AddressFamily.InterNetworkV6)
            return address.IsIPv6LinkLocal || address.IsIPv6UniqueLocal || address.IsIPv6SiteLocal;
        return false;
    }
}
