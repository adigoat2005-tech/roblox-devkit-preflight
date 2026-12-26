# Contributing

This project aims to make pre-publish source checks useful and honest. For a reproducible bug report, share a minimal **synthetic** Rojo project, Node version, operating system, exact CLI command and expected vs observed rule code. Do not share private code, personal identifiers, credentials, or full reports containing sensitive file names.

Run npm test before submitting a patch. Add a fixture covering the failure and a test that passes on the fix. Keep checks read-only, dependency-free, deterministic, bounded, and distinguish structural errors from possible review findings. Do not turn heuristic matches into assertions of security or runtime failure.

For security issues affecting the checker itself, contact the maintainer privately. Never include an exploit or real access token in a public issue.
