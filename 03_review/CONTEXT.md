# 03_review · test the packaged product

## Inputs
- Working: `../02_build/output/check.md`, `../dist/index.html` after rebuild.
- Reference: `../_shared/contract.md`, `../_templates/review.md`.

Do not exercise live services or write in an operator's browser profile.

## Process
1. Stop unless the build passes. Open the bundle in isolated Chromium using the command in [README](../README.md).
2. Inspect desktop and phone captures; record deviations and decisions needed. Copy the review template for each pass.

## Outputs
- `output/check.md` plus disposable local captures.

## Check
Browser walkthrough and link validation must pass for the named scope. Otherwise record `fail: <reason>` and return to the first affected stage. No production sign-off.
