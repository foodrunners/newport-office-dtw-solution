# Newport · evidence → local build → review

ICM pipeline, one revision per pass. Start with the first affected stage. Invalidate subsequent verdicts when inputs change. A pass applies only to the scope in that stage’s `output/check.md`; a missing or failed check stops the handoff.

1. [01_evidence](01_evidence/CONTEXT.md) qualifies inputs and sets the accuracy boundary.
2. [02_build](02_build/CONTEXT.md) produces editable source and a portable HTML build.
3. [03_review](03_review/CONTEXT.md) checks the packaged experience and records limitations.

Factory: [contract](_shared/contract.md), [review template](_templates/review.md), [link checker](_tools/links.py). Product: each `output/`. Code and data files are products, not additional stages. Root npm files keep standard tool entry points. The original note stays local and unchanged. The [basis](01_evidence/output/basis.md) is the portable brief. The normal ICM AGENTS.md entry is pending file permission; see [README](README.md) for project navigation.
