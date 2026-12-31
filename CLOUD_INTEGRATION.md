# CloudSentinel Cloud Integration Guide

How to connect CloudSentinel to real security events from AWS or GCP.

## What the endpoint accepts

`POST /api/v1/events/cloud` recognises exactly two envelope shapes:

1. **AWS GuardDuty Finding** — `source: "aws.guardduty"`, `detail-type: "GuardDuty Finding"`,
   delivered by an EventBridge API destination.
2. **GCP Pub/Sub push message** — a `message.data` field containing base64-encoded JSON
   that parses as a Security Command Center finding.

Anything else is rejected with `400 ERR_UNSUPPORTED_EVENT_SHAPE`. The endpoint does not
guess at missing fields: if a finding does not report a source IP, a risk score, or
geolocation, those are stored as null and the dashboard shows "—" rather than a
stand-in value.

> Console sign-in failures (`aws.signin` / `AWS Console Sign-in via CloudTrail`) are
> **not** currently parsed. An EventBridge rule matching them will deliver events that
> the endpoint rejects. Adding a parser is straightforward — see
> `fromGuardDuty` in [`server/routes/events.js`](server/routes/events.js) for the shape
> to follow.

## 0. Enable ingestion

The endpoint is disabled until a shared secret is set, and returns `503` before then.
In `.env`:

```env
CLOUD_EVENTS_SECRET=some-long-random-string
```

Every request must carry that value in an `X-CloudSentinel-Token` header, or it is
rejected with `401`. Without this the endpoint would let anyone write threat records
into the dashboard.

Check the current state at any time:

```bash
curl http://localhost:3001/api/v1/events/status
```

## 1. Exposing your local server

Cloud providers need a public URL. Use a tunnel such as **ngrok**:

```bash
ngrok http 3001
```

Your webhook destination is then:

```
https://<your-subdomain>.ngrok-free.app/api/v1/events/cloud
```

## 2. AWS — GuardDuty via EventBridge

### Step A: Create an API destination

1. Open the **Amazon EventBridge** console.
2. Under **Integration** → **API destinations** → **Create API destination**.
3. Set:
   - **Name**: `CloudSentinel-Webhook`
   - **Endpoint**: your ngrok URL, ending in `/api/v1/events/cloud`
   - **HTTP method**: `POST`
   - **Connection**: create a new connection with authorization type **API key**,
     key name `X-CloudSentinel-Token`, and value matching `CLOUD_EVENTS_SECRET`.

### Step B: Create a rule

1. **Rules** → **Create rule**, on the `default` event bus, type *Rule with an event pattern*.
2. Event pattern:

   ```json
   {
     "source": ["aws.guardduty"],
     "detail-type": ["GuardDuty Finding"]
   }
   ```

3. Target: **EventBridge API destination** → `CloudSentinel-Webhook`.

GuardDuty publishes severity on a 1.0–10.0 scale. CloudSentinel rescales it to 0–100
for the risk score and maps the bands as
[AWS documents them](https://docs.aws.amazon.com/guardduty/latest/ug/guardduty_findings-severity.html):
≥9.0 critical, ≥7.0 high, ≥4.0 medium, below that low.

## 3. GCP — Security Command Center via Pub/Sub

Security Command Center (SCC) publishes each finding to a Pub/Sub topic, and a push
subscription forwards it to CloudSentinel. Pub/Sub push cannot add custom headers, so
the shared secret goes in the endpoint URL as `?token=`. The server redacts it from
its request logs.

Prerequisites: the `gcloud` CLI signed in (`gcloud auth login`), Security Command
Center activated for your project or organisation, and the public tunnel URL from
step 1.

```bash
gcloud config set project YOUR_PROJECT_ID

# 1. Topic that receives findings
gcloud pubsub topics create cloudsentinel-alerts

# 2. Push subscription that forwards them to CloudSentinel
gcloud pubsub subscriptions create cloudsentinel-push   --topic=cloudsentinel-alerts   --push-endpoint="https://YOUR-TUNNEL.ngrok-free.app/api/v1/events/cloud?token=YOUR_CLOUD_EVENTS_SECRET"

# 3. SCC notification config publishing active findings to the topic
#    (use --organization=ORG_ID instead of --project for org-level SCC)
gcloud scc notifications create cloudsentinel-notify   --project=YOUR_PROJECT_ID   --location=global   --pubsub-topic=projects/YOUR_PROJECT_ID/topics/cloudsentinel-alerts   --filter='state="ACTIVE"'
```

The SCC service agent needs permission to publish to the topic; `gcloud` prompts for
or applies this when creating the notification config. If findings do not arrive,
grant `roles/pubsub.publisher` on the topic to the SCC service account shown in the
notification config.

### What is read from a finding

CloudSentinel accepts the SCC notification as published
(`{"notificationConfigName": ..., "finding": {...}}`) or a bare finding object from a
Log Router sink. From the finding it reads `category`, `severity`
(`CRITICAL`/`HIGH`/`MEDIUM`/`LOW`), `description`, `resourceName`, the caller IP
(`access.callerIp` or `sourceProperties.sourceIp`), the caller's country
(`access.callerIpGeo.regionCode`) and the MITRE tactic
(`mitreAttack.primaryTactic`).

SCC reports a severity band rather than a numeric score, so the stored risk score is
null and the dashboard shows "—". SCC gives a country but no coordinates, so GCP
findings appear in the incident list but not on the threat map, which only plots
reported coordinates.

### Test without waiting for a real finding

```bash
gcloud pubsub topics publish cloudsentinel-alerts   --message='{"finding":{"category":"TEST: Pub/Sub wiring check","severity":"LOW","description":"Manual test message, not a real finding."}}'
```

It appears on the Threats page within seconds. Resolve it there once you have seen it.

## 4. Email alerts

With no SMTP host configured, the server sets up an **Ethereal** test inbox on startup
and logs a preview link. Those mails are not delivered to real recipients. The
dashboard does not show this, so check the server log.

To send real mail, in `.env`:

```env
ADMIN_EMAIL=your-recipient@example.com
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-username@gmail.com
SMTP_PASS=your-app-password
```

## 5. Verifying the setup

```bash
curl -X POST http://localhost:3001/api/v1/events/cloud \
  -H "Content-Type: application/json" \
  -H "X-CloudSentinel-Token: $CLOUD_EVENTS_SECRET" \
  -d '{"source":"aws.guardduty","detail-type":"GuardDuty Finding","detail":{"type":"UnauthorizedAccess:EC2/SSHBruteForce","title":"SSH brute force","severity":7.5,"service":{"action":{"networkConnectionAction":{"protocol":"TCP","remoteIpDetails":{"ipAddressV4":"198.51.100.7","country":{"countryName":"Romania"}}}}}}}'
```

Expect `{"success":true,...,"source":"aws-guardduty"}`. The incident appears on the
Threats page immediately over the WebSocket, and a high-severity finding also triggers
an alert email.

To confirm rejection behaviour, post something that is neither shape:

```bash
curl -X POST http://localhost:3001/api/v1/events/cloud \
  -H "Content-Type: application/json" \
  -H "X-CloudSentinel-Token: $CLOUD_EVENTS_SECRET" \
  -d '{"title":"anything","severity":"critical"}'
```

Expect `400 ERR_UNSUPPORTED_EVENT_SHAPE` — not a threat record.
