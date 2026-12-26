# Verification

## Automated checks
Run these in the project root:

    node --test
    npm run demo

The second release audit passed all **71 tests** on Linux with Node 22.24.0 and Node 24.24.0. The test suite covers project shapes, optional mappings, class conflicts, nested project cycles, symlink/path limits, case, UTF-8, comment/string masking, review-only rules, safe output, CLI thresholds, deterministic results and diagnostic limits. The tests use synthetic fixtures; they do not require Roblox credentials or a network connection.

## Compare with Rojo
With the official Rojo 7.8.1 binary installed, from the project root:

    rojo build examples/demo/default.project.json -o demo.rbxlx
    node bin/preflight.js examples/demo/default.project.json
    rojo build examples/broken/default.project.json -o broken.rbxlx
    node bin/preflight.js examples/broken/default.project.json

Observed on Linux: the clean synthetic fixture built successfully and the checker returned zero errors. The deliberately broken fixture was rejected by Rojo and the checker reported structural failures. Additional synthetic probes confirmed optional path handling, omitted project names, inferred StarterPlayerScripts, class-vs-source conflicts, and extension case. The checker does **not** replace Rojo's validation or Roblox Studio. It may produce false-positive review hints and can miss runtime problems.

## Not yet verified
- Actual Windows execution, though CI is configured for Windows and Linux on Node 22/24.
- Roblox Studio and engine runtime behavior.
- External user testing or adoption.

Never commit confidential project inputs, scan reports, credentials, third-party binaries, or generated place files.
- HTML reports were checked structurally (expected finding rows, escaped content, no scripts). Live desktop/mobile browser rendering could not be verified in this environment because the browser binary was unavailable.
