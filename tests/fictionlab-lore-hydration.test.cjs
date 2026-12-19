'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'AI_Scenario_Exporter_v6.2.user.js'), 'utf8');

function loadHelper(startMarker, endMarker, prelude, args = []) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, 'helper source range exists');
  return vm.runInNewContext(
    '(function(' + args.join(',') + ') {' + prelude + source.slice(start, end) + '; return {' +
      'normalizeLoreIdentity, upsertHydratedLoreEntry, extractFictionLabLoreEntry' +
    '}; })'
  );
}

test('FictionLab hydration visits all eleven Lore category filters', () => {
  const match = source.match(/const FICTIONLAB_LORE_CATEGORIES = \[([\s\S]*?)\];/);
  assert.ok(match, 'category list exists');
  const categories = Array.from(match[1].matchAll(/"([^"]+)"/g), item => item[1]);
  assert.deepEqual(categories, [
    'Character', 'Location', 'Faction', 'Item', 'Rule', 'Lore',
    'Secret', 'Monster', 'Starts', 'Event', 'Intimacy'
  ]);
});

test('hydrated entries deduplicate by normalized category plus title and preserve richer fields', () => {
  const start = source.indexOf('    function normalizeLoreIdentity');
  const end = source.indexOf('    function extractFictionLabLoreEntry', start);
  assert.ok(start >= 0 && end > start);
  const helperSource = source.slice(start, end);
  const context = { store: { fullLoreAndCharacters: {
    'legacy-id-7': {
      name: 'The Old Keep', category: 'Location',
      description: 'Short preview', content: 'Short preview', triggers: ['keep']
    }
  } } };
  vm.runInNewContext(helperSource, context);
  const result = vm.runInNewContext(
    'upsertHydratedLoreEntry({ title: " the old keep ", category: " location ", ' +
    'description: "A complete description of the old keep and its surrounding grounds.", ' +
    'content: "A complete description of the old keep and its surrounding grounds.", ' +
    'triggers: ["keep", "old keep"], imageUrl: "https://fictionlab.ai/image-cdn/lore-images/keep.png" })',
    context
  );
  const entries = Object.values(context.store.fullLoreAndCharacters);
  assert.equal(entries.length, 1, 'existing IndexedDB record is updated rather than duplicated');
  assert.equal(result.name, 'the old keep');
  assert.match(result.description, /complete description/);
  assert.deepEqual(Array.from(result.triggers), ['keep', 'old keep']);
  assert.equal(result.imageUrl, 'https://fictionlab.ai/image-cdn/lore-images/keep.png');
});

test('modal extraction captures title, category, triggers, full content and image URL', () => {
  const start = source.indexOf('    function extractFictionLabLoreEntry');
  const end = source.indexOf('    function getFictionLabLoreCardTitle', start);
  assert.ok(start >= 0 && end > start);
  const helperSource = source.slice(start, end);
  const heading = { innerText: 'The Glass Observatory', textContent: 'The Glass Observatory' };
  const image = {
    currentSrc: 'https://fictionlab.ai/image-cdn/lore-images/observatory.png',
    src: 'https://fictionlab.ai/image-cdn/lore-images/observatory.png',
    getAttribute: () => '/image-cdn/lore-images/observatory.png'
  };
  const modal = {
    innerText: [
      'The Glass Observatory',
      'Category: Location',
      'Triggers: observatory, glass tower',
      'Description: A complete location entry.',
      'It includes the upper gallery and the old star charts.'
    ].join('\n'),
    querySelector: () => heading,
    querySelectorAll: selector => selector === 'img' ? [image] : []
  };
  const context = {
    resolveCdnUrl: value => value,
    addResolvedImage: () => {}
  };
  vm.runInNewContext(helperSource, context);
  const result = vm.runInNewContext(
    'extractFictionLabLoreEntry(modal, "Lore")',
    { ...context, modal }
  );
  assert.equal(result.name, 'The Glass Observatory');
  assert.equal(result.category, 'Location');
  assert.deepEqual(Array.from(result.triggers), ['observatory', 'glass tower']);
  assert.match(result.description, /upper gallery/);
  assert.equal(result.imageUrl, image.currentSrc);
});

test('hydration runs only after the FictionLab Lore tab scan and merges into the export store', () => {
  assert.match(source, /if \(SITE\.name === "FictionLab" && \/\^Lore\$\/i\.test\(tabName\)\) \{\s*await hydrateFictionLabLoreTab/);
  assert.match(source, /fullLoreAndCharacters:\s*\{\}/);
  assert.match(source, /fullLoreAndCharacters:\s*Object\.values\(store\.fullLoreAndCharacters\)/);
});
