// Run from the repository root. No network calls or access to the live n8n database.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
const { tables, seedRows } = read('n8n/schemas/data-tables.json');
const setup = read('n8n/setup/seed-defaults.json');
const workflows = readdirSync('n8n/workflows').filter(f => f.endsWith('.json'))
  .map(f => read('n8n/workflows/' + f));
const tableIds = new Set(tables.map(t => t.id));
const workflowIds = new Set(workflows.map(w => w.id));
assert.equal(tableIds.size, tables.length);
assert.equal(workflowIds.size, workflows.length);
assert.ok(workflows.length && tables.length);

for (const w of [setup, ...workflows]) {
  assert.equal(w.active, false, w.name + ' must be an inactive export');
  for (const key of ['shared', 'pinData', 'staticData', 'meta', 'activeVersion']) {
    assert.ok(!(key in w), 'Remove runtime metadata: ' + key);
  }
  const names = new Set(w.nodes.map(n => n.name));
  assert.equal(names.size, w.nodes.length);
  for (const n of w.nodes) {
    assert.ok(!n.credentials && !n.webhookId, 'Remove instance bindings from ' + n.name);
    const table = n.parameters.dataTableId?.value;
    if (table && !table.startsWith('=')) assert.ok(tableIds.has(table), 'Unknown table in ' + n.name);
    const ref = n.parameters.workflowId?.value;
    if (ref && !ref.startsWith('=')) assert.ok(workflowIds.has(ref), 'Unknown workflow in ' + n.name);
  }
  for (const [source, outputs] of Object.entries(w.connections)) {
    assert.ok(names.has(source), source);
    for (const link of Object.values(outputs).flat(2).filter(Boolean)) {
      assert.ok(names.has(link.node), link.node);
    }
  }
}

const assignments = setup.nodes.find(n => n.name === 'Table IDs').parameters.assignments.assignments;
for (const t of tables) {
  const create = setup.nodes.find(n => n.name === t.name)?.parameters;
  const columns = [...t.columns].sort((a,b) => a.index - b.index).map(({name,type}) => ({name,type}));
  assert.deepEqual(create?.columns.column, columns, 'Check setup schema for ' + t.name);
  assert.ok(assignments.some(a => a.name === t.id && a.value.includes("$('" + t.name + "')")));
  const seeds = setup.nodes.filter(n => n.parameters.operation === 'upsert' &&
    n.parameters.dataTableId.value.includes("$('" + t.name + "')"));
  assert.deepEqual(seeds.map(n => n.parameters.columns.value), seedRows[t.name] ?? [], t.name);
}
console.log(`Verified ${workflows.length} product workflows, one setup workflow and ${tables.length} table schemas.`);

if (process.argv[2] === '--prepare-import') {
  const ids = read('.local/ids.json');
  const values = tables.map(t => ids[t.id]);
  assert.ok(values.every(id => typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id)));
  assert.equal(new Set(values).size, tables.length);
  for (const w of workflows) {
    for (const n of w.nodes) {
      const ref = n.parameters.dataTableId;
      if (ref && !ref.value.startsWith('=')) ref.value = ids[ref.value];
    }
  }
  mkdirSync('.local', { recursive: true });
  writeFileSync('.local/waap-import.json', JSON.stringify(workflows, null, 2) + '\n');
  console.log('Prepared .local/waap-import.json. No import performed.');
}
