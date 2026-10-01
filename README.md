# CloudSentinel

A Zero-Trust / confidential-computing / post-quantum-cryptography security dashboard.
React 19 + TypeScript + Vite on the front end, Express 5 + SQLite (sql.js) on the back.

Academic / portfolio project.

## What is actually implemented

This table is the contract. Nothing in the UI reports a value it did not compute,
and nothing reports a security verdict without a real verification behind it.

| Capability | Status | How |
| --- | --- | --- |
| **Post-quantum cryptography** | **Real** | ML-KEM-768 (FIPS 203) and ML-DSA-65 (FIPS 204) executed in-process via [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum). The PQC page runs a genuine keygen → encapsulate → decapsulate and a sign/verify with a tampered-message negative control, and reports the measured byte sizes and timings. |
| **Zero-Trust trust scoring** | **Real** | `T = 0.30·Identity + 0.25·Device + 0.25·Behaviour + 0.20·Network`, computed from each session's stored attributes. Drives the posture cards and the policy evaluation tool. |
| **Cloud event ingestion** | **Real, opt-in** | `POST /api/v1/events/cloud` parses AWS GuardDuty Findings (via EventBridge) and GCP Pub/Sub push messages. Unrecognised payloads are rejected with 400. Requires `CLOUD_EVENTS_SECRET`; returns 503 until set. |
| **Anomaly detection** | **Real heuristic** — not ML | Documented rules with fixed weights over live sessions and threats. There is no trained model, no training set, and therefore no precision/recall/F1 — computing those needs ground-truth labels this platform does not have. |
| **Audit trail** | **Real** | Append-only SQLite table with request-ID correlation. Not cryptographically signed. |
| **Alert email** | **Real** | Nodemailer. With no SMTP host configured, mail goes to an Ethereal test inbox and the UI says so. |
| **TEE remote attestation** | **Honest placeholder** | Verifying an enclave quote needs attesting hardware (Intel SGX/TDX, AMD SEV-SNP) and a reachable Intel PCS / AMD KDS endpoint. Neither exists in a local demo, so the Attestation and Workloads pages render "not connected" and name the variables that would enable it. They never render a pass/fail. |

### Empty by default

The database ships with **no sample data**. A first run creates the schema and one
administrator account from `ADMIN_PASSWORD`, and nothing else. Every page starts in
a real empty state and fills in only from genuine ingestion or a real engine run.

## Getting started

```bash
npm install
```

Copy `.env.example` to `.env` and set at minimum `JWT_SECRET`, `JWT_REFRESH_SECRET`
and `ADMIN_PASSWORD`. Then:

```bash
npm run dev:full
```

Front end on `http://localhost:5173`, API on `http://localhost:3001`.

To re-create the database from scratch, delete `cloudsential.db` and restart.

## Optional integrations

Each is off unless its variables are set, and each reports its own availability
through `GET /api/v1/events/status` and `GET /api/v1/attestation/status`.

**Cloud event ingestion** — set `CLOUD_EVENTS_SECRET`, then post with the secret in
the `X-CloudSentinel-Token` header. See [CLOUD_INTEGRATION.md](CLOUD_INTEGRATION.md)
for the EventBridge and Pub/Sub setup.

**TEE attestation** — set `ATTESTATION_PROVIDER` and `ATTESTATION_PROVIDER_URL`. Note
that this build ships no provider client: with the URL set, the engine reports that
fact rather than attempting the exchange. Wiring a real PCS/KDS client is the
remaining work for this capability.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev:full` | API and front end together |
| `npm run dev` / `npm run dev:server` | One or the other |
| `npm run type-check` | `tsc --noEmit` |
| `npm run test` | Vitest (unit + integration) |
| `npm run build` | Production build |

## Design system

All colour, radius, shadow, spacing and typography values live in
[`src/styles/tokens.css`](src/styles/tokens.css); `tailwind.config.ts` maps its scales
onto those variables and defines no literal values of its own. Every token pair used
for text clears WCAG AA (lowest measured 4.74:1).

Motion goes through [`src/lib/motion.ts`](src/lib/motion.ts), which collapses to
opacity-only or instant variants under `prefers-reduced-motion`, backed by a CSS
rule in `index.css`.

## Notes on the docs

[`docs/cloudsentinel_technical_specification.md`](docs/cloudsentinel_technical_specification.md)
describes a broader target architecture — Go and Python services, Kafka, PyTorch,
`liboqs` — than this repository implements. Treat it as a design document, and the
table above as the description of the running code.
