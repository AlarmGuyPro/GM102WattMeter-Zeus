# Releasing, and listing in the Zeus community catalog

Summarised from the catalog's own guide,
[Zeus-SDR/zeus-community-features CONTRIBUTING.md](https://github.com/Zeus-SDR/zeus-community-features/blob/main/CONTRIBUTING.md),
as it stood at catalog commit `b2bde14` (2026-12-11). If anything here
disagrees with that guide, the guide wins. Read it again before submitting:
the rules have changed before.

## Status

| Date | What happened |
|---|---|
| 2026-12-14 | 0.9.0 written. On Linux x64, against catalog commit `b2bde14`, with a ZIP built from a fresh clone of the branch: package validator valid, security scan clear (0 fail, 0 review, 3 info), rebuild check clear, and the registry, schema and submission validators pass with the draft entry. Not yet installed in Zeus, not yet tried with a real meter, not released, not submitted. |

## The order that matters

The catalog rebuilds the feature from the commit named in the listing and
compares the result with the ZIP, and the commit hash is stamped into the
DLL. So the ZIP has to be built from exactly the commit that gets listed:

1. Merge everything for the version into `main`. CI must be green.
2. Test that commit (see "Before submitting").
3. Build the ZIP from that commit: run the **Draft a release** workflow.
4. Publish the draft release. From then on that version's bytes never change.
5. Open the listing pull request on the catalog.

If anything needs fixing after step 3, delete the draft, fix, and start again
from step 1. After step 4, a fix means a new version number.

## Before submitting

- [ ] Installed the ZIP in Zeus and checked the panel on every system the
      listing will claim. See [HARDWARE-TESTING.md](HARDWARE-TESTING.md).
- [ ] Tried it with a real GM-102.
- [ ] Looked at the panel in Zeus's dark and light themes. If the reviewers
      want screenshots from inside Zeus, take them there; the set in
      `docs/screenshots` is from the local preview.
- [ ] Version agrees in `plugin.json`, the `.csproj`, `ui/package.json`, the
      operator README heading and CHANGELOG (with the release date).
- [ ] CI green on the release commit for Linux, Windows and macOS.

## Build the ZIP

On GitHub: **Actions, Draft a release, Run workflow** (branch `main`). It
builds from a clean checkout of the current `main` commit, runs the tests and
the Zeus validator and scan, and creates a **draft** release `v<version>` with
the ZIP and its `.sha256` attached. The run's summary shows the SHA-256 and
the commit. It refuses to run if that version already has a release.

By hand instead (Linux, so the result matches the catalog's rebuild):

```sh
git clone https://github.com/AlarmGuyPro/GM102WattMeter-Zeus build && cd build
(cd ui && npm ci --ignore-scripts && npm run build)
pwsh src/Gm102WattMeter/build-package.ps1
```

## Check it the way the catalog will (Linux)

From a clone of the catalog repository, against a second fresh clone of this
repository at the same commit (needs `bubblewrap`):

```sh
dotnet build Zeus.CommunityFeatures.slnx -c Release --nologo
npx --yes -p ajv-cli@5.0.0 -p ajv-formats@3.0.1 ajv validate --spec=draft2020 --strict=false -c ajv-formats -s schema/zeus-build.schema.json -d <fresh clone>/zeus-build.json
pwsh tools/validate-package.ps1 -PackagePath <zip> -ExpectedId io.github.alarmguypro.gm102wattmeter -ExpectedVersion <version> -ExpectedSdkAbi 1 -ExpectedSdkMinVersion 1.5.0 -ManifestSchemaPath schema/plugin.schema.json
dotnet tools/PackageSecurityScan/bin/Release/net10.0/PackageSecurityScan.dll scan --package <zip>
pwsh tools/verify-source-build.ps1 -PackagePath <zip> -SourceDirectory <fresh clone> -OutputDirectory <empty dir outside the clone>
```

## Publish the release

1. Open the draft at https://github.com/AlarmGuyPro/GM102WattMeter-Zeus/releases
2. Check the tag is `v<version>` and the target is the commit the workflow
   built from.
3. Publish. Never replace the files afterwards.
4. Check that
   `https://github.com/AlarmGuyPro/GM102WattMeter-Zeus/releases/download/v<version>/io.github.alarmguypro.gm102wattmeter-<version>.zip`
   downloads and its SHA-256 matches the `.sha256` file.

## Registry entry

Fork Zeus-SDR/zeus-community-features, branch
`community/io.github.alarmguypro.gm102wattmeter-<version>` from current
`upstream/main`, and edit only `registry.json`: add the entry below to
`plugins` and set the top-level `generated` to the current UTC time.
[catalog/registry-entry-0.9.0.json](catalog/registry-entry-0.9.0.json) is the
same entry as a file.

```json
{
  "id": "io.github.alarmguypro.gm102wattmeter",
  "channel": "community",
  "name": "GM-102 Watt Meter",
  "description": "Forward and reflected power, SWR and return loss from a GM-102 SWR & wattmeter kit, with an SWR alarm and the meter's own settings. Reads the meter through the GM-102 Watt Meter desktop app or a serial-to-network server.",
  "author": "KQ4WLR",
  "license": "GPL-2.0-or-later",
  "homepage": "https://github.com/AlarmGuyPro/GM102WattMeter-Zeus",
  "categories": ["monitors"],
  "verified": false,
  "versions": [{
    "version": "0.9.0",
    "sdkAbi": 1,
    "sdkMinVersion": "1.5.0",
    "platforms": ["any"],
    "downloadUrl": "https://github.com/Zeus-SDR/zeus-community-features/releases/download/community-io.github.alarmguypro.gm102wattmeter-v0.9.0/io.github.alarmguypro.gm102wattmeter-0.9.0.zip",
    "sha256": "<64 lowercase hex, from the release>",
    "source": {
      "repository": "https://github.com/AlarmGuyPro/GM102WattMeter-Zeus",
      "commit": "<40-character commit the ZIP was built from>",
      "package": "https://github.com/AlarmGuyPro/GM102WattMeter-Zeus/releases/download/v0.9.0/io.github.alarmguypro.gm102wattmeter-0.9.0.zip"
    }
  }]
}
```

- `downloadUrl` is the catalog's custody URL. It returns 404 until a
  maintainer copies the ZIP there. Your own release URL goes in
  `source.package` and the pull request text, never in `downloadUrl`.
- `platforms: ["any"]` is right: the package is managed code only.
- `categories`: `monitors` is the closest one in use today. The maintainers
  may prefer another.
- No `subscription` field. `verified` stays `false`.

Then run the catalog's own checks from section 7 of their guide
(`validate-registry.ps1`, the schema checks, and the rest).

## The pull request

Title: `feat(registry): add io.github.alarmguypro.gm102wattmeter 0.9.0`
(a later version uses `release` instead of `add`).

[catalog/pr-description-0.9.0.md](catalog/pr-description-0.9.0.md) is their
template filled in as far as it can be before the release. Fill in the
commit, SHA-256 and test results, tick only what is true, and attach the
pictures from `docs/screenshots` (drag them into the description on GitHub).

The catalog's own rules for its repository say commits and pull requests
there carry no AI attribution, so the draft has none.

## A later version

Bump the version everywhere, update CHANGELOG, merge, then the same steps.
In `registry.json` add the new version at the top of `versions` and keep the
old ones. Title: `feat(registry): release io.github.alarmguypro.gm102wattmeter <version>`.
