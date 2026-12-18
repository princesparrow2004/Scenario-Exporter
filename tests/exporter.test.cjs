'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'AI_Scenario_Exporter_v6.1.user.js'), 'utf8');

function block(startMarker, endMarker) {
  const start = source.indexOf(startMarker), end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, 'missing source block: ' + startMarker);
  return source.slice(start, end).trim();
}

test('scenario root merge rejects conflicting text and accepts a true expansion', () => {
  const code = block('function mergeScenarioRootField(', 'function captureScenarioRoot(');
  const factory = vm.runInNewContext('(function(store,isEmptyValue){return (' + code + ');})');
  const store = {scenarioRoot:{description:'Original accurate description.'}};
  const empty = v => v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
  const merge = factory(store, empty);
  merge('description','A longer but conflicting inaccurate description with extra words.','test');
  assert.equal(store.scenarioRoot.description,'Original accurate description.');
  merge('description','Original accurate description. Additional verified detail.','test');
  assert.equal(store.scenarioRoot.description,'Original accurate description. Additional verified detail.');
});

test('tab field merge keeps distinct positional fields separate', () => {
  const merge = vm.runInNewContext('(' + block('function mergeTabsFieldRecords(', 'async function autoScrollAndOpenEntries(') + ')');
  const result = merge([{label:'input_0',value:'Character name'}],[{label:'input_0',value:'Scenario title'}]);
  assert.equal(result.length,2);
});

test('tab field merge retains richer same-label values and captures new fields', () => {
  const merge = vm.runInNewContext('(' + block('function mergeTabsFieldRecords(', 'async function autoScrollAndOpenEntries(') + ')');
  const result = merge([{label:'Description',value:'A complete description with details.'}],[{label:'Description',value:'A complete description'},{label:'Greeting',value:'Hello there.'}]);
  assert.equal(result.length,2);
  assert.equal(result[0].value,'A complete description with details.');
  assert.equal(result[1].value,'Hello there.');
});

test('IndexedDB scanning is cursor-based, bounded, and includes nested result records', () => {
  const code = block('async function harvestIndexedDB()', 'async function expandVisibleToggles(');
  assert.match(code,/openCursor\(\)/);
  assert.doesNotMatch(code,/!val\.scenarios\s*&&\s*!val\.results/);
  assert.match(code,/scanned >= 5000/);
  assert.match(code,/5 \* 1024 \* 1024/);
});

test('tab readiness requires consecutive stable samples and checks rendered text', () => {
  const code = block('async function waitForTabContentReady(', '// Merge a single snapshot field');
  assert.match(code,/maxPolls = 30/);
  assert.match(code,/stablePolls >= 3/);
  assert.match(code,/root\.innerText/);
});

test('download Blob URL revocation is deferred', () => {
  assert.match(source,/setTimeout\(\(\) => URL\.revokeObjectURL\(url\), 1000\)/);
});
