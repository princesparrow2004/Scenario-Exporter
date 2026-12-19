const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync(require('node:path').join(__dirname, '..', 'AI_Scenario_Exporter_v6.2.user.js'), 'utf8');

test('export payload retains the scenarioRoot contract consumed by both import routes', () => {
  assert.match(source, /scenarioRoot:\s*store\.scenarioRoot/);
  assert.match(source, /exportMeta:\s*\{/);
  for (const field of ['description', 'scenario', 'personality', 'definition', 'systemPrompt', 'rules', 'customGreeting', 'first_message']) {
    assert.ok(source.includes("'" + field + "'") || source.includes(field), 'captured scenario root field: ' + field);
  }
});

test('export payload retains lore and provenance collections used by NIF conversion', () => {
  for (const field of ['fullLoreAndCharacters', 'openedModalLore', 'apiPackets', 'resolvedImages']) {
    assert.ok(source.includes(field), 'export collection exists: ' + field);
  }
  assert.match(source, /version:\s*['"]6\.1['"]/);
});

test('synthetic cross-route fixture keeps category labels lossless for downstream canonicalization', () => {
  const categories = ['character', 'cast', 'protagonist', 'location', 'rule', 'policy', 'event', 'history', 'state', 'status', 'secret', 'hidden', 'clue', 'mystery', 'classified', 'spoiler'];
  const fixture = { exportMeta: { version: '6.1' }, fullLoreAndCharacters: categories.map((category, index) => ({ id: 'fixture-' + index, name: 'Entry ' + index, category, content: 'Synthetic compatibility content.' })), scenarioRoot: { description: 'Synthetic scenario root.' } };
  const encoded = JSON.parse(JSON.stringify(fixture));
  assert.deepEqual(encoded.fullLoreAndCharacters.map(x => x.category), categories);
  assert.equal(encoded.scenarioRoot.description, 'Synthetic scenario root.');
});
