# Can the planner trust the SE carbon dioxide reading?

**Proposed read-only architecture · offline contract test only.** First ask facilities staff to show the existing BMS/iBMS trend. If it already answers the question, link to that view where permitted. Add a twin data path only if spatial context or cross-system comparison helps someone decide what to inspect.

## Start with one point, not a building feed

The [Level 8 study](level-8-services.md) proposes a sensor in Keppel east. The [point schedule](../../02_build/output/services.ts) calls its carbon dioxide reading `L08-IAQ.CO2`, in ppm. This is a **model ID**, not an installed tag. Neither the source, room served, calibration nor update rate is confirmed. A single sensor cannot establish whole-floor air quality, an equipment fault or Green Mark performance.

1. **Owner and BMS operator:** identify an approved historian export or read-only view, its owner, permitted users, sample cadence, timestamp convention, quality codes and permitted retention. Prefer a redacted, time-bounded export for reconciliation before a connection. No controller access, acknowledgement or command path.
2. **Facilities engineer:** sign off a revisioned mapping of site → level → served zone → sensor → model point to the source system and exact native tag. Check units, sensor range, calibration, effective dates and whether quality flags survive export. Never map by display name. Reject ambiguous mappings.
3. **Integration service (proposed):** authenticate the source independently of the payload. Normalise source time to UTC; stamp receipt at ingress. Preserve native quality and mapping revision. Deduplicate by source, tag, revision and observation time; quarantine conflicting duplicates. Store late samples as history, never as a newer current reading. A recent invalid sample must not reveal an older value as current.
4. **Read API (proposed):** enforce site/point access before returning any data, including history. Recheck age at read time. Return state, provenance, units and time; drop the value when unavailable. Log access and rejected records without raw payloads. Keep credentials and upstream endpoints out of the browser. The [product contract](../../_shared/contract.md) proposes Fastify and PostgreSQL, not a deployment decision.
5. **Building (future):** identify the source, zone, observation time in Singapore and age. Show a gap and reason during loss; never substitute zero, a cached last value or a [simulation](simulation.md). The BMS remains responsible for alarms and control. An acceptable reading says nothing about whether conditions are normal.

## Offline proof and release gate

Run `node --test 03_review/observation.test.ts` from the repository root. The [checks](../../03_review/observation.test.ts) exercise the [fixture validator](../../02_build/output/observation.ts) with a `fixture-` source, not a browser-supplied permission. `receivedAt` and `now` are epoch milliseconds. Only `accepted` returns a number and it is always labelled `fixture`. All other states return null. A numeric zero is distinct from a gap.

`checkFixture` checks a single JSON sample against a separate test mapping. The v1 fixture is not a live schema: require exact fields, source/tag pair, ppm, good quality, canonical UTC milliseconds and a finite value within the configured range. Reject future or reversed timestamps. At the maximum age the value expires, measured from observation, **not** receipt. The example range (0–5,000 ppm) and expiry (60 seconds) describe a fictional instrument, not operating thresholds. Missing or malformed mappings yield `restricted`.

`replayFixture` evaluates a finite batch for one fixed mapping. The latest observation time wins regardless of arrival order. Collapse identical readings; withhold conflicting values or quality at the latest instant until a strictly newer valid sample arrives. A newer explicit gap replaces a good value. Reject a malformed batch rather than guessing which reading to show. No history is stored across calls. This is not a streaming adapter, a database or a BMS connection.

Before any live trial, reconcile an authorised sample against the original trend, including a gap, a late delivery, a quality change and recovery. Confirm site access denial, loss of permissions, stale cache eviction and disconnect behaviour. Record discrepancies, agreed latency and retention, operator acceptance and a tested disconnect procedure. No approval or suitable export means the study stays offline.
