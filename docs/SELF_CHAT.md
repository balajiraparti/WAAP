# Milestone 1 · Register one WhatsApp account and test self-chat

**Current scope** — Every alert goes only to the linked account's Message Yourself conversation. No other number, Telegram, email, native push service or call is configured. Severity changes the message label and, later, when the system sends it. It cannot force a phone to sound.

Registration for this prototype means linking one WhatsApp test account under your Windows user. There is no hosted sign-up, separate password or contact form. This is a short-lived terminal utility. It does not stay online, run the n8n dispatcher, monitor your chats for alerts or mark messages read. The library can receive WhatsApp synchronization traffic while linked.

## Try it on Windows

1. Use a test account. [Baileys is unofficial](https://baileys.wiki/production) and account restrictions are possible. Open a private PowerShell terminal with enough space for the full QR. Node 22.16+ with built-in SQLite is required. Dependencies are installed on this machine. On a fresh checkout run `npm ci --ignore-scripts` inside `bridge` first.
2. Run these commands. Docker and MCP are independent of this test.

   ```powershell
   Set-Location D:\Projects\WAAP\bridge
   npm run register
   ```

3. On the phone, open **WhatsApp → Linked devices → Link a device** and scan the QR in the terminal. Never share the QR or paste it into chat. Wait for “Device linked”. Registration sends no test message. An already saved session is checked online instead of starting a second registration.
4. Run `npm run status` to check for saved local credentials. This command does not verify the connection online.
5. Put WhatsApp in the background. Run the following command, then lock the phone within ten seconds. Ctrl+C cancels during the countdown.

   ```powershell
   npm run test-self
   ```

6. Observe the lock screen before opening WhatsApp. Then check Message Yourself for exactly one `(Pingmark) [TEST]` message. The command submits one fixed message. It accepts neither recipient nor custom text. If the outcome is unknown, check the chat before running it again.

| Check | Record on the phone |
|---|---|
| Registration | Device appears under Linked devices and the terminal exits without sending |
| Session reuse | The second command works without another scan |
| Message arrival | Exactly one test in Message Yourself and nothing in any other conversation |
| Notification | Record banner, vibration and sound separately, including any Focus or Do Not Disturb setting |

If the chat shows the message without a push, record “chat only”. Keep the single-channel plan and do not claim reliable wake-up alerts. No external fallback will be activated.

## Session safety and recovery

The local Baileys SQLite database in `%LOCALAPPDATA%\WAAP\session` contains sensitive credentials. It is separate from n8n. It relies on local Windows account and disk protections, with no additional database encryption. Keep the folder private and do not sync or commit it. Use one command at a time. Closing the terminal ends the socket but leaves the device linked.

To revoke access, log out the linked device from WhatsApp on your phone. If the credentials expired, first confirm the device is unlinked, close the utility and remove the dedicated `WAAP\session` folder under Local AppData before pairing again. If the QR wraps, widen the terminal and retry. If registration times out, inspect Linked devices before scanning again.

## Milestone 2 · Offline input

From the repository root run `npm --prefix bridge run demo`. On a fresh checkout install dependencies with `npm --prefix bridge ci --ignore-scripts` first. The demo uses the Baileys protobuf codec to encode and decode a fictional group message, prints one normalized event and checks that replay produces no second event. It never connects to WhatsApp or n8n. Do not forward the sample output to a production webhook.

The reader accepts plain or extended text from one specified direct chat or group with known mute and archive flags. It skips history, outgoing messages, unsupported content and other chats. Duplicate protection covers the last 1,000 accepted IDs per reader and resets on restart. An offline test runs the exported WF-1 schema expression. Live chat state, persistent deduplication and HTTP delivery remain future work.

## Next small milestones

1. **Owner pairing and one self-test** — implemented here. Complete the phone checks above.
2. **One input** — implemented offline against the [ingestion contract](API_AND_WEBHOOK_CONTRACTS.md).
3. **One rule** — prove the normal `deadline` case and a negative control through a private authenticated WF-1. Keep the old Cloud exports inactive. Replace SUB-1 with a self-only send path and remove Telegram dependencies from WF-ERR before any publication. Accept only a self target resolved from the socket. Record accepted, failed and unknown outcomes separately.
4. **One live test chat** — opt in a consenting test group, validate a muted VIP, and confirm one self-message without a loop. Then add edits, time-based critical escalation and other features separately.
