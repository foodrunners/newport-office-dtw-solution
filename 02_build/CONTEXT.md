# 02_build · implement one usable increment

## Inputs
- Working: `../01_evidence/output/basis.md` and `../01_evidence/output/check.md`.
- Reference: `../_shared/contract.md`, `../package.json`.

Select only the affected module. No unrelated building data.

## Process
1. Stop without an evidence pass. Add a failing behaviour check in `../03_review/` before changing source.
2. Edit `output/` and run commands at repository root. Keep external effects out of the client.

## Outputs
- Editable application in `output/`; reproducible standalone `dist/index.html` at repository root (not versioned).

## Check
Run `npm run check` and record the result in `output/check.md`. No pass on a command failure.
