// SPDX-License-Identifier: GPL-2.0-or-later
using KQ4WLR.Gm102WattMeter;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Gm102WattMeter.Tests;

/// <summary>
/// Runs the real plugin backend outside Zeus, mounted where Zeus mounts it, and
/// serves the local preview page beside it, so the panel can be tried against
/// the real backend:
/// <code>
/// cd ui &amp;&amp; npm run preview
/// dotnet run --project tests/Gm102WattMeter.Tests -c Release -- serve 5102
/// </code>
/// then open http://127.0.0.1:5102/?backend=live . Development only; this is
/// not part of the package and is not how Zeus hosts the plugin.
/// </summary>
public static class DevHost
{
    public static async Task<int> RunAsync(string[] args)
    {
        int port = args.Length > 0 && int.TryParse(args[0], out int p) ? p : 5102;
        string? root = FindRepoRoot();
        if (root is null) { Console.Error.WriteLine("Can't find the repository root (zeus-build.json)."); return 2; }
        string preview = Path.Combine(root, "ui", "preview");
        if (!File.Exists(Path.Combine(preview, "dist", "preview.js")))
        {
            Console.Error.WriteLine("Build the preview first: cd ui && npm ci && npm run preview");
            return 2;
        }

        var plugin = new Gm102Plugin();
        await plugin.InitializeAsync(new FakePluginContext(), default);

        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls($"http://127.0.0.1:{port}");
        var app = builder.Build();
        plugin.MapEndpoints(app.MapGroup($"/api/plugins/{FakePluginContext.Id}"));
        app.MapGet("/", () => Results.File(Path.Combine(preview, "index.html"), "text/html"));
        app.MapGet("/dist/preview.js", () => Results.File(Path.Combine(preview, "dist", "preview.js"), "text/javascript"));

        await app.StartAsync();
        Console.WriteLine($"GM-102 plugin dev host: http://127.0.0.1:{port}/?backend=live  (Ctrl+C to stop)");
        await app.WaitForShutdownAsync();
        await plugin.ShutdownAsync(default);
        return 0;
    }

    private static string? FindRepoRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
            if (File.Exists(Path.Combine(dir.FullName, "zeus-build.json"))) return dir.FullName;
        return null;
    }
}
