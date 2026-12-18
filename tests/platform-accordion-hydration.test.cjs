'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'AI_Scenario_Exporter_v6.1.user.js'), 'utf8');

function extractionHelpers() {
  const start = source.indexOf('    function readHydrationField');
  const end = source.indexOf('    async function hydratePlatformAccordionTab', start);
  assert.ok(start >= 0 && end > start, 'platform extraction helpers exist');
  const code = source.slice(start, end);
  const context = {};
  vm.runInNewContext(code + '; this.extractPlatformAccordionEntry = extractPlatformAccordionEntry;', context);
  return context.extractPlatformAccordionEntry;
}

function fixtureRoot(text, title) {
  const heading = { innerText: title, textContent: title, getAttribute: () => null };
  return {
    innerText: text,
    textContent: text,
    querySelector: () => heading,
    querySelectorAll: () => []
  };
}

test('AI Dungeon Story Card hydration extracts type, triggers, entry and notes', () => {
  const extract = extractionHelpers();
  const fixture = [
    'The Moonlit Archive',
    'Type: Location',
    'Triggers: moonlit archive, silver stacks',
    'Entry: An ancient library beneath the northern observatory.',
    'Its catalog records the names of forgotten constellations.',
    'Notes: The brass key is held by the archivist.'
  ].join('\n');
  const result = extract(fixtureRoot(fixture, 'The Moonlit Archive'), {}, 'AIDungeon', 'Story Card');
  assert.equal(result.title, 'The Moonlit Archive');
  assert.equal(result.category, 'Location');
  assert.deepEqual(Array.from(result.triggers), ['moonlit archive', 'silver stacks']);
  assert.match(result.entry, /forgotten constellations/);
  assert.match(result.notes, /brass key/);
});

test('DreamGen role and world fixtures are captured as distinct categories', () => {
  const extract = extractionHelpers();
  const role = extract(fixtureRoot([
    'Captain Elara Venn', 'Role: Navigator', 'Description: A careful pilot who charts unstable nebula routes.',
    'Personality: Patient, observant, and precise.'
  ].join('\n'), 'Captain Elara Venn'), {}, 'DreamGen', 'Role');
  const world = extract(fixtureRoot([
    'The Glass Nebula', 'World: Outer Reach', 'Lore: A region of luminous dust and abandoned relay stations.',
    'Notes: The relay network predates the current star map.'
  ].join('\n'), 'The Glass Nebula'), {}, 'DreamGen', 'World');
  assert.equal(role.category, 'Role');
  assert.equal(role.role, 'Navigator');
  assert.match(role.description, /unstable nebula routes/);
  assert.equal(world.category, 'World');
  assert.equal(world.world, 'Outer Reach');
  assert.match(world.description, /abandoned relay stations/);
});

test('JanitorAI Lorebook and Script fixtures retain body and notes', () => {
  const extract = extractionHelpers();
  const lore = extract(fixtureRoot([
    'The Ember Treaty', 'Category: Lorebook', 'Keys: ember treaty, ash concord',
    'Content: The city-states signed the treaty after the winter comet passed.',
    'Notes: Keep the original seal in the western vault.'
  ].join('\n'), 'The Ember Treaty'), {}, 'JanitorAI', 'Lorebook');
  const script = extract(fixtureRoot([
    'Stellar Navigation Rules', 'Type: Script', 'Description: Ships must log each relay transition.',
    'Notes: The mock fixture uses no executable script payload.'
  ].join('\n'), 'Stellar Navigation Rules'), {}, 'JanitorAI', 'Script');
  assert.equal(lore.category, 'Lorebook');
  assert.deepEqual(Array.from(lore.keys), ['ember treaty', 'ash concord']);
  assert.match(lore.content, /winter comet/);
  assert.match(lore.notes, /western vault/);
  assert.equal(script.category, 'Script');
  assert.match(script.description, /relay transition/);
});

test('category plus title identity is deduplicated while richer fields are retained', () => {
  const start = source.indexOf('    function normalizeLoreIdentity');
  const end = source.indexOf('    function extractFictionLabLoreEntry', start);
  assert.ok(start >= 0 && end > start);
  const context = { store: { fullLoreAndCharacters: {
    'legacy-entry': { name: 'The Moonlit Archive', title: 'The Moonlit Archive', category: 'Location', description: 'Short preview', notes: 'Existing note' }
  } } };
  vm.runInNewContext(source.slice(start, end), context);
  const result = vm.runInNewContext(
    'upsertHydratedLoreEntry({ name: " the moonlit archive ", category: " location ", description: "A complete description of the archive and its hidden catalog.", content: "A complete description of the archive and its hidden catalog.", triggers: ["archive"], notes: "Expanded curator notes" })',
    context
  );
  assert.equal(Object.keys(context.store.fullLoreAndCharacters).length, 1);
  assert.match(result.description, /hidden catalog/);
  assert.equal(result.notes, 'Expanded curator notes');
});

test('platform passes are isolated to their matching tabs and chat pagination is upward-only', () => {
  assert.match(source, /SITE\.name === "AIDungeon" && \/\^Story Cards\?\$\/i\.test\(tabName\)/);
  assert.match(source, /SITE\.name === "DreamGen" && \/\^\(Roles\?\|Characters\?\|World\|Lore\)\$\/i\.test\(tabName\)/);
  assert.match(source, /SITE\.name === "JanitorAI" && \/\^\(Lorebook\|Script\)\$\/i\.test\(tabName\)/);
  assert.match(source, /await paginateChatHistoryUpward\(SITE\.name, sleep, statusCallback\)/);
  assert.match(source, /scroller\.scrollTo\(\{ top: 0, behavior: "instant" \}\)/);
  assert.match(source, /await hydratePlatformAccordionTab\(SITE\.name, "Lorebook", sleep, statusCallback\)/);
  assert.match(source, /await hydratePlatformAccordionTab\(SITE\.name, "Script", sleep, statusCallback\)/);
});

test('network interception hooks remain present and hydration is kept in the DOM scan layer', () => {
  assert.match(source, /XMLHttpRequest\.prototype\.open/);
  assert.match(source, /window\.fetch\s*=/);
  assert.match(source, /WebSocket/);
  assert.match(source, /text\/event-stream/);
  assert.match(source, /reader\.read/);
  const hydration = source.indexOf('    function readHydrationField');
  const titleDetection = source.indexOf('    function detectExportTitle');
  assert.ok(hydration > 0 && titleDetection > hydration);
});
