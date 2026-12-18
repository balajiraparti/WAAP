import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const read = path => JSON.parse(readFileSync(new URL('../n8n/' + path, import.meta.url)));
const { seedRows } = read('schemas/data-tables.json');
const { nodes } = read('workflows/wf-1-ingest-and-triage-whatsapp-events.json');
// Runs the trusted local WF-1 Code node only. No HTTP, cache writes or delivery.
const evaluate = new Function('$', nodes.find(n => n.name === 'Evaluate UC-1 and UC-2 Triage').parameters.jsCode);
const vip = seedRows['WAAA Rules'].find(r => r.ruleType === 'contact');
function triage(body, overrides = {}, original = {}) {
  const rows = {
    'Receive WAAA Ingest Webhook': [{ body: { eventType: 'message', messageId: 'm1', senderId: 'guest', body, ...overrides } }],
    'Load Active Rules': seedRows['WAAA Rules'],
    'Load Skill Playbook': seedRows['WAAA Skill Store'],
    'Lookup Original For Edit': [original],
  };
  return evaluate(name => ({
    first: () => ({ json: rows[name][0] }),
    all: () => rows[name].map(json => ({ json })),
  }))[0].json;
}

test('muted VIP takes precedence over suppression', () => {
  const result = triage('coupon deadline', { isMuted: true, isGroup: true, senderAlt: vip.pattern + '@s.whatsapp.net' });
  assert.equal(result.triaged.severity, 'critical');
  assert.ok(result.triaged.matchedRules.includes(vip.ruleKey));
});
test('deadline matches a standalone word', () => {
  assert.deepEqual(triage('Deadline tomorrow').triaged.matchedRules, ['keyword:deadline']);
});
for (const phrase of ['deadlines', 'no deadline', 'coupon deadline', 'cultural fest deadline']) {
  test('ignore ' + phrase, () => assert.equal(triage(phrase).triaged.alertDispatched, false));
}
test('ignore own messages', () => assert.equal(triage('deadline', { isFromMe: true }).triaged.alertDispatched, false));
test('edit inherits archived status and uses original cache key', () => {
  const result = triage('update', { eventType: 'edit', originalMessageId: 'old', senderId: vip.pattern },
    { messageId: 'old', isGroup: true, isArchived: true });
  assert.equal(result.cacheMessageId, 'old');
  assert.deepEqual(result.triaged.matchedRules, [vip.ruleKey]);
});
