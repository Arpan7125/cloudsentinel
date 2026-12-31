# CloudSentinel

A Zero-Trust / confidential-computing / post-quantum-cryptography security dashboard.
React 19 + TypeScript + Vite on the front end, Express 5 + SQLite (sql.js) on the back.

Academic / portfolio project.

![Threats page of the demo, with sample incidents on a world map](docs/screenshot-threats.png)

## Demo

**[Open the live demo](https://cloudsentinel-demo-gdf1.onrender.com)**. It sleeps when nobody uses it, so the first load
can take a minute.

To run it yourself:

```bash
npm install
npm run build
DEMO_MODE=true SERVE_WEB=true npm start
```

Open `http://localhost:3001` and press **Start the demo**. No account and no secrets
are needed. In PowerShell, set the variables first with `$env:DEMO_MODE='true'` and
`$env:SERVE_WEB='true'`.

Each visitor gets a private copy of the application: its own in-memory database, event
stream and scoring engines, filled with sample data and deleted after 30 minutes without
use or after 2 hours. A shared account would have shown visitors each other's IP
addresses on the Sessions page and let them sign each other out.

The incidents are sample GuardDuty and Security Command Center findings, marked
`[SAMPLE]`, that go through the same parser as real ones. Sample users end in `.sample`.
Passwords, two-factor setup, Google sign-in and email are off in the demo.

Behind a reverse proxy, set `TRUST_PROXY_HOPS` to the number of proxies. On Render that is
`3`: your own session on the Sessions page then shows your real address.

## What is actually implemented

This table is the contract. Nothing in the UI reports a value it did not compute,
and nothing reports a security verdict without a real verification behind it.

| Capability | Status | How |
| --- | --- | --- |
| **Post-quantum cryptography** | **Real** | ML-KEM-768 (FIPS 203) and ML-DSA-65 (FIPS 204) executed in-process via [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum). The PQC page runs a genuine keygen → encapsulate → decapsulate and a sign/verify with a tampered-message negative control, and reports the measured byte sizes and timings. |
| **Zero-Trust trust scoring** | **Real** | `T = 0.30·Identity + 0.25·Device + 0.25·Behaviour + 0.20·Network`, computed from each session's stored attributes and re-evaluated every 30 s. The formula and weights are this project's own. No location or IP-reputation service is connected, so for real sign-ins those two inputs stay neutral. Every sign-in opens a session; revoking it or signing out invalidates its tokens immediately. Drives the posture cards and the policy evaluation tool. |
| **Two-factor authentication** | **Real, opt-in per account** | TOTP (RFC 6238) implemented on `node:crypto` and checked against the RFC test vectors. Secrets are stored AES-256-GCM encrypted; used codes cannot be replayed. Set up under *Account security*. A session counts as MFA-verified only if its sign-in included a valid code. |
| **Device posture** | **Real, opt-in** | `scripts/device-posture-agent.mjs` reads Windows' own status — antivirus/endpoint protection (Security Center), BitLocker on the system drive, days since the last update — and reports it to `POST /api/v1/device-posture` with `DEVICE_POSTURE_SECRET`. Reports apply only to the user's sessions from the same machine. Unreadable values count as unverified. |
| **Cloud event ingestion** | **Real, opt-in** | `POST /api/v1/events/cloud` parses AWS GuardDuty Findings (via EventBridge) and GCP Pub/Sub push messages. Unrecognised payloads are rejected with 400. Requires `CLOUD_EVENTS_SECRET`; returns 503 until set. |
| **Anomaly detection** | **Real heuristic** — not ML | Documented rules with fixed weights over live sessions and threats. There is no trained model, no training set, and therefore no precision/recall/F1 — computing those needs ground-truth labels this platform does not have. |
| **Threat map** | **Real** | World map on the Threats page plotting ingested incidents at the coordinates their source event reported (GuardDuty remote-IP geolocation). Incidents without coordinates are counted, never placed. Country outlines are bundled (Natural Earth via `world-atlas`), so it works offline. |
| **Policies** | **A register** | Policies can be recorded, switched on and off, and a trust threshold can be tried against live sessions. CloudSentinel is not in front of any network and blocks nothing. |
| **Audit trail** | **Real** | Append-only SQLite table with request-ID correlation. Not cryptographically signed. |
| **Alert email** | **Real** | Nodemailer. With no SMTP host configured, mail goes to an Ethereal test inbox and the server log has the link. |
| **TEE remote attestation** | **Honest placeholder** | Verifying an enclave quote needs attesting hardware (Intel SGX/TDX, AMD SEV-SNP) and a reachable Intel PCS / AMD KDS endpoint. This build has neither, so the Attestation and Workloads pages say it is not available. They never render a pass/fail. |

### Empty by default

Outside demo mode, the database ships with **no sample data**. A first run creates the schema and one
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

Open the dashboard at `http://localhost:5173`. Vite proxies `/api` and the `/ws`
event stream to the API on port 3001, so the browser only ever talks to one origin.

Tests (`npm run test`) run against a throwaway database in the temp directory and
never touch `cloudsential.db`.

To re-create the database from scratch, delete `cloudsential.db` and restart.

## Optional integrations

Each is off unless its variables are set, and each reports its own availability
through `GET /api/v1/events/status` and `GET /api/v1/device-posture/status`.

**Two-factor authentication** — no configuration needed. Sign in, open the account
menu → *Account security*, add the key to an authenticator app, and confirm a code.
From the next sign-in, the session's identity score no longer carries the
80-point no-MFA penalty.

**Device posture agent** — set `DEVICE_POSTURE_SECRET` in `.env`, restart the API,
sign in from the browser, then on the same Windows machine run:

```bash
node scripts/device-posture-agent.mjs --user admin
```

Add `--interval 300` to re-report every five minutes. The agent prints each reading
and the resulting score. A device is *compliant* only if endpoint protection is
running, the system drive is BitLocker-encrypted, and the last update is at most
65 days old.

**Cloud event ingestion** — set `CLOUD_EVENTS_SECRET`, then post with the secret in
the `X-CloudSentinel-Token` header. See [CLOUD_INTEGRATION.md](CLOUD_INTEGRATION.md)
for the EventBridge and Pub/Sub setup.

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
for text is meant to clear WCAG AA (4.5:1) in both themes; the lowest measured is 4.66:1.

The design is tuned for projection: light theme by default (switchable in the
header), Atkinson Hyperlegible Next and Mono bundled with the app so it renders
offline, a 17px root size, sentence-case labels of at least 12px, and key numbers
set large enough to read from the back of a room.

Motion goes through [`src/lib/motion.ts`](src/lib/motion.ts), which collapses to
opacity-only or instant variants under `prefers-reduced-motion`, backed by a CSS
rule in `index.css`.

## Notes on the docs

[`docs/cloudsentinel_technical_specification.md`](docs/cloudsentinel_technical_specification.md)
describes a broader target architecture — Go and Python services, Kafka, PyTorch,
`liboqs` — than this repository implements. Treat it as a design document, and the
table above as the description of the running code.
