# WAAP portal design review

## Working identity

**Pingmark** pairs the sound of an incoming message with the act of marking one that matters. The Margin Tab points to the heavier middle line. Its angle repeats in the selected row. Keep the mark static so the processing animation carries the motion.

Import the [outlined wordmark and symbol](pingmark.svg), [48px symbol](pingmark-icon.svg) or [16px favicon](pingmark-16.svg) into Figma. Use the lockup at 160 × 32 on desktop and 140 × 28 on phones. Keep one spine width clear on all sides. The symbol and i dot use #2449C3, the lettering #18233A. Use the simplified favicon for tight spaces.

This is a naming proposal for review. Trademark and domain availability are unchecked. The project, live portal and alert prefix keep their existing names.

## Selected prototype

Open the [private Stitch project](https://stitch.google.com/projects/10893367449017671325) and preview **01 Monitor** or **01 Monitor (Mobile)**. The [standalone copy](prototype.html) runs locally with fictional examples. Both sizes combine Index selection, Margin typography and the Relay animation.

Select an event and replay its path. Compare a blocked message with an interview. Under Alert rules, change a keyword priority, add a sample sender and review learned suggestions. Use Connection to pause and simulate pairing. Reset demo restores all sample data. No real classifier, pairing, persistence or WhatsApp sending is involved.

## Earlier directions

Open [the comparison](compare.html) locally. Switch between directions, pick the same fictional event and replay the short motion. This is a design study. The monitor navigation and connection label inside each specimen are illustrative. No message is sent or stored.

## Current portal

- The pairing code placeholder competes with the messages even when pairing has not started. Open it on demand.
- Similar rounded containers make connection, test input, destination and activity look equally urgent. Lead with the decision list.
- The test form sits above live activity. Move it to a secondary action and keep previews clearly identified.
- Several health labels are packed into one pill. Show connection first and make diagnostic details available on demand.
- The rules screen explains priorities in a separate column. Put an example beside the setting.
- The static feed needs a quiet arrival cue. Honor reduced motion and preserve scroll position.

## Recommendation

Start with Margin for frequent checks. It gives the most space to what happened and when. Use Relay if troubleshooting the workflow is the primary task. Choose Index if changing rules while reading messages matters most.

The combined prototype above is awaiting review before integration. All examples below use fictional information.

# WAAP / Margin

## Product
WAAP monitors WhatsApp for a single owner and submits selected alerts to Message Yourself. Open the monitor immediately. Keep Monitor and Rules visible. No landing page.

## Character
Quiet, printed, precise. Faster reading.

## World
A morning paper with a narrow time column. Use a single continuous sheet and thin rules. Give the latest urgent item a generous two-line headline.

## Moments
Place the matched word in the margin on the next line. Expand the rule directly underneath for priority and scope changes.

## Signature
A short red line in the margin marks a critical entry. Keep subdued entries on the same baseline.

## Color
Canvas #FAF8F2, text #1F2421, emphasis #AC3326, secondary text #64645E, hairlines #DFDCD2. Use status words alongside marks. Keep success quiet. Reserve strong color for the decision that matters.

## Typography
Georgia and Segoe UI. Use a 36/40 regular serif title and 22/28 event headings. Keep controls in 14/20 Segoe UI. Align 13px tabular times right in an 84px gutter.

## Layout
Set the reading width to 880px. Use 24px between entries and 8px between headline and status. Use square corners and no shadows. Keep the time above the title under 680px. Retain the margin mark and use 16px page padding.

## Motion
Draw the margin stroke downward over 180ms once on arrival. Leave the text stationary. With reduced motion enabled, show the final state immediately. No looping, flashing, auto-scroll or focus theft.

## Components and states
- Put connection state beside the WhatsApp action. Reveal a QR only during pairing. Retain the account risk warning before connection.
- Use masked previews. Always distinguish preview, blocked, no alert, submission and unconfirmed send. Submission does not prove delivery.
- Preserve keyword, sender and learned preference controls. State the scope and priority in words. Use one 16px line icon family and a 4px spacing grid.
- Show a plain empty state with one next action. Separate test messages from live activity. Keep n8n and detector health available in details.
- Use visible keyboard focus, at least 44px touch controls and AA contrast. Announce new decisions politely without reading message content aloud.

## Trade-off
Best for quick daily checks. The airier rows fit fewer events.

# WAAP / Relay

## Product
WAAP monitors WhatsApp for a single owner and submits selected alerts to Message Yourself. Open the monitor immediately. Keep Monitor and Rules visible. No landing page.

## Character
Technical, exact, restrained. Follow each decision.

## World
A dark instrument panel for a night shift. Align events in a narrow table under a horizontal path from receipt to submission.

## Moments
Selecting an entry exposes its route. Separate local checks, masked inference and self-chat submission. Route changes belong in Rules.

## Signature
A small square travels between the actual processing stages once. A blocked event ends at the privacy check.

## Color
Canvas #14191B, text #EEF4F1, emphasis #79E1B4, secondary text #A3B3B1, hairlines #354043. Use status words alongside marks. Keep success quiet. Reserve strong color for the decision that matters.

## Typography
Segoe UI and Consolas. Use a 26/32 medium sans title and 15/20 event labels. Reserve 13/20 Consolas for times, masked codes and stage labels.

## Layout
Use a 1040px maximum, 24px gutters, 56px rows, 4px radii. Group rows by time. Never show made-up performance data. Under 680px, stack the route steps vertically and move disposition under the event label.

## Motion
Advance the square in 120ms per completed stage. Stop on failure. No idle animation or glow. With reduced motion enabled, show the final state immediately. No looping, flashing, auto-scroll or focus theft.

## Components and states
- Put connection state beside the WhatsApp action. Reveal a QR only during pairing. Retain the account risk warning before connection.
- Use masked previews. Always distinguish preview, blocked, no alert, submission and unconfirmed send. Submission does not prove delivery.
- Preserve keyword, sender and learned preference controls. State the scope and priority in words. Use one 16px line icon family and a 4px spacing grid.
- Show a plain empty state with one next action. Separate test messages from live activity. Keep n8n and detector health available in details.
- Use visible keyboard focus, at least 44px touch controls and AA contrast. Announce new decisions politely without reading message content aloud.

## Trade-off
Best for diagnosing missing alerts. More technical detail to scan.

# WAAP / Index

## Product
WAAP monitors WhatsApp for a single owner and submits selected alerts to Message Yourself. Open the monitor immediately. Keep Monitor and Rules visible. No landing page.

## Character
Geometric, crisp, direct. Tune the rules.

## World
A desk of blue index dividers. Pair an inbox on the left with a single rule inspector on the right.

## Moments
Select an event to inspect its source, scope and minimum priority. Use explicit Save and Cancel for edits, with a preview of the affected rule.

## Signature
The selected row has a small blue cut-out tab that points to its rule. Keep this shape exclusive to selection.

## Color
Canvas #F5F7FB, text #18233A, emphasis #2449C3, secondary text #54617A, hairlines #D5DDEB. Use status words alongside marks. Keep success quiet. Reserve strong color for the decision that matters.

## Typography
Trebuchet MS and Segoe UI. Use 30/36 Trebuchet MS for the title and 16/24 Segoe UI for events. Keep secondary labels at 13/20.

## Layout
Use a 1040px max, a 56/44 split, 24px padding, 8px control radii. Draw one divider between panes. At 760px collapse to the list. Open rule details as a full-width view with Back and preserved scroll position.

## Motion
Slide the tab into position over 160ms. Swap the inspector text in a 100ms fade. Keep the list fixed. With reduced motion enabled, show the final state immediately. No looping, flashing, auto-scroll or focus theft.

## Components and states
- Put connection state beside the WhatsApp action. Reveal a QR only during pairing. Retain the account risk warning before connection.
- Use masked previews. Always distinguish preview, blocked, no alert, submission and unconfirmed send. Submission does not prove delivery.
- Preserve keyword, sender and learned preference controls. State the scope and priority in words. Use one 16px line icon family and a 4px spacing grid.
- Show a plain empty state with one next action. Separate test messages from live activity. Keep n8n and detector health available in details.
- Use visible keyboard focus, at least 44px touch controls and AA contrast. Announce new decisions politely without reading message content aloud.

## Trade-off
Best for frequent rule changes. Narrow screens need a second view.
