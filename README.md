# Pingmark

Pingmark watches new WhatsApp texts for deadlines, urgent changes and messages from priority contacts, even in muted or archived groups. It sends matching alerts to your own **Message Yourself** chat. A local portal shows how each decision was made.

> (Pingmark) [CRITICAL · Urgent] 🚨 Interview starts in twenty minutes

[Setup](#setup) · [Daily startup](#daily-startup) · [Architecture](#architecture) · [Design choices](#design-choices) · [Results](#results) · [Tests](#tests)

![Pingmark Activity showing an urgent interview, a deadline, a suppressed message, a privacy block and a meeting](docs/screenshots/monitor.png)

*Actual portal with fictional messages and local n8n decisions. The phone, service indicators and timestamps are simulated. No WhatsApp messages were sent for these screenshots.*

> [!WARNING]
> [Baileys](https://baileys.wiki/) is an unofficial linked-device client. WhatsApp may restrict the account. Use a secondary test account and consenting participants. Keep the QR code private. The single-user portal has no separate login. Keep both services on loopback.

## Setup

**Already configured?** Skip to [daily startup](#daily-startup). The following steps are for a new Windows installation with an empty n8n volume.

Use PowerShell 7, Git, Docker Desktop with Compose, Node.js 22.16 or newer with npm, and 64-bit Python 3.11 available as `python`. Allow several GB for the local privacy detector. Start Docker Desktop first.

### 1. Install the bridge and privacy detector

```powershell
git clone https://github.com/balajiraparti/WAAP.git
Set-Location WAAP
git switch dev
npm --prefix bridge ci --ignore-scripts
python --version
./scripts/install-pii.ps1
```

### 2. Create the local configuration

Generate the n8n encryption key **once**. The command refuses to overwrite an existing file. When restoring a database, restore its original key instead.

```powershell
node -e "require('fs').writeFileSync('.env','N8N_ENCRYPTION_KEY='+require('crypto').randomBytes(32).toString('hex')+'\n',{flag:'wx'})"
```

For NVIDIA fallback, append `NVIDIA_API_KEY=<your key>` on a separate line in the ignored `.env` file. The FreeModel key is supplied to the installer in step 4. Keep credentials and the WhatsApp session out of Git.

### 3. Start n8n and create the tables

```powershell
docker compose up -d --wait
Invoke-RestMethod http://localhost:5678/healthz/readiness
```

1. Open [n8n](http://localhost:5678) and create the local owner account.
2. Import [seed-defaults.json](n8n/setup/seed-defaults.json) in the workflow editor. Run it manually **once** to create seven tables and seed the defaults.
3. Copy the single object from the **Table IDs** node into `.local/ids.json` in the repository. Save the object without a surrounding array. The installer uses these IDs to map the [workflow template](n8n/workflows/portal.json) to your instance.

### 4. Install the classifier and launch Pingmark

Enter the FreeModel key at the masked prompt. The installer binds local credentials, publishes the portal classifier and restarts n8n. Reinstalling replaces that workflow. Leave the legacy workflows inactive.

```powershell
$env:FREEMODEL_API_KEY = Read-Host 'FreeModel API key' -MaskInput
try { ./scripts/install-portal.ps1 }
finally { Remove-Item Env:FREEMODEL_API_KEY -ErrorAction SilentlyContinue }
npm --prefix bridge run portal
```

### 5. Try a preview, then link a phone

Open [Run test](http://127.0.0.1:8787/#test). Wait for **n8n · Connected** and **PII · Ready**. Preview `Interview starts in twenty minutes` and look for **Urgent · Critical**. Previews use the real workflow and can call external providers. They never send WhatsApp messages.

For live monitoring, open [Connection](http://127.0.0.1:8787/#connection) and select **Connect WhatsApp**. On the phone, choose **Linked devices → Link a device** and scan the QR. Ask a consenting participant to send the example text. Confirm the alert in Message Yourself. **Submitted to self** means the bridge received a message ID. Phone delivery and lock-screen notifications need separate verification.

## Daily startup

Run from the repository root with Docker Desktop open.

```powershell
docker compose up -d --wait
npm --prefix bridge run portal
```

Open [Pingmark](http://127.0.0.1:8787/) and connect the saved account. Keep the terminal open and the computer awake. Closing the tab leaves monitoring running. To shut down, select **Stop monitoring**, press **Ctrl+C** in the terminal and run `docker compose stop`. Preserve the Docker volume and its encryption key.

## Architecture

```mermaid
flowchart TD
    WA[WhatsApp linked device] --> B[Node.js and Baileys bridge]
    B --> P[Local rules and Python PII detector]
    P -->|Authenticated local webhook| G{n8n privacy gate}
    G -->|Blocked or local decision| D[Apply local decision and priority rules]
    G -->|Eligible masked text| F[FreeModel GPT-6.2 Astra]
    F -->|Valid decision| D
    F -->|Failure or invalid output| N[NVIDIA Nemotron 3.5 Super VL]
    N -->|Valid decision or local fallback| D
    D --> R[Bridge receives category and severity]
    R -->|Masked activity| UI[Local portal]
    R -->|Approved live alert| S[WhatsApp Message Yourself]
    B -->|Read or admin deletion notice| S
    UI -->|Rules and approvals| DB[(Local SQLite)]
    DB --> B
```

The [Node bridge](bridge/src/portal.mjs) runs on the host at `127.0.0.1:8787`. [Docker Compose](compose.yaml) runs one n8n instance with SQLite at `127.0.0.1:5678`. The bridge posts to `/webhook/waap-portal`. No public webhook or tunnel is required.

## Design choices

| Choice | What it means in practice |
| --- | --- |
| Local privacy checks | The local webhook receives original text and sender IDs for matching. External models receive eligible masked text and fixed instructions. Suspected secrets are blocked. If masking fails, classification stays local. Masking can miss personal details. |
| One delivery destination | Only the bridge can send to the linked owner. It uses original text for live message alerts and masked text for the portal. Model output cannot choose a recipient or supply the outgoing message. |
| Layered classification | FreeModel gets 20 seconds, followed by NVIDIA for up to 11 seconds on failure. Invalid responses or outages fall back to local rules. Urgent relative-time matches can bypass both services. |
| Explicit control | Contact and keyword rules set minimum priority. Manual rules apply across accounts on this installation. Learned preferences are scoped to an account, sender and group and require approval. |
| Limited retention | Activity keeps 50 events in memory. The bridge tracks up to 2,000 message keys per connection. Deletion notices omit deleted text. There is no durable retry queue. |

## Results

In the [Activity screenshot](docs/screenshots/monitor.png), five fictional inputs produced three simulated alert submissions and two no-alert decisions. The test used synthetic sender IDs and a stand-in for the detector. The two model decisions came from FreeModel.

| Input | Decision | Outcome |
| --- | --- | --- |
| Interview starts in twenty minutes | Local urgency check | 🚨 Critical |
| Application deadline tomorrow | Deadline | ⏳ Normal |
| No deadline this week | Suppressed | No alert |
| Fictional one-time password | Privacy block | No alert |
| Meeting tomorrow | Meeting | 📅 Normal |

### Configure alert rules

Choose a keyword or priority contact, set a minimum priority, and limit the rule to all chats, direct chats, groups, or muted and archived chats. A privacy block still takes precedence.

![Alert rules editor with the deadline keyword set to Normal for all chats](docs/screenshots/rules.png)

### Review learned preferences

Use WhatsApp’s **Reply** action on three different texts from the same sender in one muted or archived group. Reply within ten minutes of each text. The [Learned tab](http://127.0.0.1:8787/#learned) updates about every two seconds. Match the group code to Activity, then approve, dismiss or forget the suggestion. The example below uses synthetic reply counts.

![Learning Insights showing three sender codes with one, two and three replies and the approval explanation](docs/screenshots/learned.png)

**Limits.** Monitoring covers new text messages. History and media are skipped. Time detection covers explicit relative phrases rather than full calendar scheduling. Read status, mute flags and admin removals depend on events WhatsApp supplies. Missing events or downtime can cause missed alerts.

## Tests

Run the offline checks from the repository root.

```powershell
node scripts/workflows.mjs
npm --prefix bridge test
node simulator/triage.test.mjs
```

With the detector installed and n8n running, verify masking and the live classifier separately. The integration test uses fictional messages, external model requests and a simulated phone. It specifically expects the primary provider to succeed.

```powershell
.local/pii/Scripts/python.exe bridge/test/check_pii.py
$env:WAAP_INTEGRATION = '1'
try { npm --prefix bridge test }
finally { Remove-Item Env:WAAP_INTEGRATION }
```

## Project references

- [Portal operation and troubleshooting](docs/PORTAL.md) · [Pairing and session recovery](docs/SELF_CHAT.md) · [Local n8n and backups](docs/LOCAL.md)
- [Workflow snapshot guide](n8n/README.md) · [Baileys evaluation](docs/BAILEYS.md) · [Project history](docs/PROJECT_STATUS.md)
- [Original requirements](docs/PRD.md) · [Architecture research](docs/ARCHITECTURE.md) · [System design](docs/SYSTEM_DESIGN.md) · [API drafts](docs/API_AND_WEBHOOK_CONTRACTS.md) · [Data model](docs/DATA_MODEL_AND_WORKFLOWS.md) · [Learning research](docs/AGENT_PATTERNS_AND_RESEARCH.md)

Earlier design documents include proposed features and inactive workflows. Use the portal guide for the running system. Development happens on `dev`. Releases move to `main` on owner approval.
