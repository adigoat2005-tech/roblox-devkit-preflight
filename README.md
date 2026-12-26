# Roblox DevKit — Preflight

**Catch source-project problems before opening Roblox Studio.** A small, offline, read-only release checker for Rojo-based projects. It never executes a game's scripts, loads marketplace assets, contacts Roblox, uploads source, or changes the project. Independent community tool; not affiliated with Roblox or Rojo.

## Quick start

Install Node.js **22.20+** (Node 24 recommended). No runtime dependencies and no npm installation needed.

    node bin/preflight.js /path/to/game/default.project.json
    node bin/preflight.js /path/to/game/default.project.json --format json
    node bin/preflight.js /path/to/game/default.project.json --format html > preflight.html

Open the HTML report in a browser; it works offline. Keep reports private if filenames or local project structure are confidential. Write the report outside source directories used by Rojo.

Try the included, original sample:

    npm test
    npm run demo
    node bin/preflight.js examples/broken/default.project.json

The last sample intentionally fails. It demonstrates a missing mapping, duplicate init scripts and missing candidate sibling module. It is not intended for Studio publication.

## What it checks

| Area | What is reported |
|---|---|
| Project manifest | Invalid JSON, missing tree, invalid name type, malformed children, class/property/attribute shapes and selected project options |
| Rojo mappings | Missing and optional paths, nested projects and cycles, known class/path conflicts, outside-root/symlink skips, simple ignore globs |
| Filesystem | Multiple init scripts, possible same-name instance collisions, uppercase script extensions and case portability problems |
| Models & metadata | Basic JSON model and metadata structure; explicitly declared spawn locations; opaque file count |
| Local dependency hints | Simple literal sibling requires (direct or one literal WaitForChild); unresolved candidates are warnings, not proven runtime failures |
| Luau review prompts | Numeric asset requires and dynamic code, WaitForChild without timeout, server remote handlers, selected persistence operations |
| Reports | Deterministic text, JSON and offline HTML; relative filenames, line numbers, rule codes, Studio checklist |

Errors indicate supported structural failures. Warnings are candidates for manual review. Info items are review prompts, not proven bugs. A remote handler may already validate its inputs; a persistence method may already have proper error handling. None of these prompts establishes a vulnerability.

### CI

    node bin/preflight.js default.project.json --format json --fail-on warning

- Exit 0: no errors and scan completed within documented scope (warnings are allowed unless requested).
- Exit 1: errors found, or warnings when using --fail-on warning.
- Exit 2: wrong command/path or incomplete scan with no matching failure.

## Scope and limitations

This is a preflight checklist, not a Luau parser, official Rojo validator, API schema checker, asset rights audit, or security certification. It checks string-valued and optional-object $path mappings in Rojo project files, including nested projects. Behavior was compared with Rojo 7.8.1. Unknown or more complex mapping shapes and custom sync rules are reported as unsupported; outside-root paths and symlinks are intentionally not followed. Standard dependency/metadata folders such as node_modules, .git, .hg and .svn are skipped during implicit directory traversal. Relative sibling hints are lexical, not full graph resolution. Studio-authored objects, dynamically generated instances, services, external packages, string interpolation, arbitrary requires, full Luau semantics, and binary/XML model/place contents are not resolved. It counts explicit spawn declarations only; runtime spawn locations must be tested. It does not verify API IDs/asset permissions or attempt to validate receipt processing. JSON model and metadata checks are structural only. No source analysis is sent anywhere; the user chooses which project to scan.

File reads are capped at 2 MiB, manifest traversal at 20,000 entries/100 levels, diagnostics at 5,000 plus a limit marker. Coverage is marked partial when a limit or unsupported file access prevents scanning. Use a trusted, stable local workspace (not one concurrently mutated by an attacker). Ignore glob matching uses the current Node POSIX glob implementation; it is not a full Rojo ignore grammar. Linux testing passed on Node 22.24.0 and 24.24.0; Windows CI is configured but actual Windows execution has not yet been verified. The synthetic clean project also builds with Rojo 7.8.1; Studio runtime testing still needs to occur.

## Launch checklist (still required)

1. Run Rojo build and open your place in Studio.
2. Test spawn, respawn, server/client and multiplayer, devices and data persistence.
3. Review remote input authorization/validation/rate limiting and asset ownership.
4. Complete the current experience reach and content rating requirements on Creator Hub.

References: [Rojo project format](https://rojo.space/docs/v7/project-format/), [Rojo sync details](https://rojo.space/docs/v7/sync-details/), [Roblox client/server security](https://create.roblox.com/docs/scripting/security/client-server-boundary), [Studio testing](https://create.roblox.com/docs/studio/testing-modes), [publishing](https://create.roblox.com/docs/production/publishing/publish-games-and-places).

## Development

    npm test

Tests cover structural checks, sandboxed path behavior, lexing, reports and CLI exit codes. Build an example fixture and a regression test when proposing a rule. Don't submit private games or credentials. Released under the MIT License. See [LICENSE](LICENSE).
