'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'AI_Scenario_Exporter_v6.1.user.js'), 'utf8');

function scrollHarness({ initialHeight, innerHeight = 1000, chat = false, expandAtStart = 0, expandedHeight = 0 }) {
  const positions = [];
  let expandCalls = 0;
  let messageHarvests = 0;
  let imageHarvests = 0;
  const scroller = {
    scrollHeight: initialHeight,
    scrollTo({ top }) { positions.push(top); }
  };
  const fnStart = source.indexOf('async function scrollSinglePass(');
  const fnEnd = source.indexOf('// Lightweight readiness poll for tab content.', fnStart);
  assert.ok(fnStart >= 0 && fnEnd > fnStart, 'scrollSinglePass source block exists');
  const fnSource = source.slice(fnStart, fnEnd);
  const run = vm.runInNewContext(
    '(function(window, expandVisibleToggles, harvestDomChatMessages, harvestDomImages) {' +
      fnSource + '; return scrollSinglePass; })',
    {}
  )(
    { innerHeight },
    async () => {
      expandCalls++;
      if (expandCalls === expandAtStart) scroller.scrollHeight = expandedHeight;
    },
    () => { messageHarvests++; },
    () => { imageHarvests++; }
  );
  return {
    positions, scroller,
    run: () => run(scroller, { querySelectorAll: () => [] }, chat, 'Test', () => {}, async () => {}),
    counts: () => ({ expandCalls, messageHarvests, imageHarvests })
  };
}

test('auto-scroll follows content revealed by expanding sections during the scan', async () => {
  const h = scrollHarness({ initialHeight: 1000, expandAtStart: 1, expandedHeight: 2400 });
  await h.run();
  assert.ok(h.positions.includes(1700), 'scanner should continue into the newly expanded lower content');
  assert.ok(h.positions.at(-1) >= 1700);
});

test('auto-scroll retains its 45,000px safety bound on very long pages', async () => {
  const h = scrollHarness({ initialHeight: 90000 });
  await h.run();
  assert.ok(h.positions.length > 1);
  assert.ok(Math.max(...h.positions) <= 45000, 'scan must remain within the established safety cap');
});

test('chat scans harvest DOM messages at every scroll position without expanding page controls', async () => {
  const h = scrollHarness({ initialHeight: 2600, chat: true });
  await h.run();
  const counts = h.counts();
  assert.ok(h.positions.length >= 3, 'chat page should be scanned across multiple positions');
  assert.equal(counts.messageHarvests, h.positions.length);
  assert.equal(counts.imageHarvests, h.positions.length);
  assert.equal(counts.expandCalls, 0, 'chat scanning must not click expansion controls');
});

function scenarioTabHelper(elements) {
  const start = source.indexOf('function getScenarioEditorTabs(');
  const end = source.indexOf('async function autoScrollAndOpenEntries(', start);
  assert.ok(start >= 0 && end > start, 'verified tab discovery helper exists');
  const context = {
    document: { querySelectorAll: () => elements }
  };
  return vm.runInNewContext(
    source.slice(start, end) + '; ({ getScenarioEditorTabs });',
    context
  ).getScenarioEditorTabs;
}

function tabElement({ label, tagName = 'BUTTON', role = '', parent = null, nav = false, explicit = false } = {}) {
  const el = {
    tagName, innerText: label, textContent: label, parentElement: parent,
    getAttribute(name) { return name === 'role' ? role || null : null; },
    hasAttribute(name) { return explicit && (name === 'aria-controls' || name === 'aria-selected'); },
    closest(selector) { return nav && /nav|header|a/.test(selector) ? {} : (selector.includes("tablist") && role === 'tab' ? {} : null); },
    getBoundingClientRect() { return { top: 20 }; }
  };
  return el;
}

test('automatic tab discovery ignores isolated buttons and ordinary navigation links', () => {
  const random = tabElement({ label: 'Story' });
  const link = tabElement({ label: 'Lore', tagName: 'A', nav: true });
  const getTabs = scenarioTabHelper([random, link]);
  assert.deepEqual(Array.from(getTabs(['Story', 'Lore'])), []);
});

test('automatic tab discovery accepts a sibling group of genuine editor tab buttons', () => {
  const parent = { querySelectorAll: () => [details, plot, story] };
  const details = tabElement({ label: 'Details', parent });
  const plot = tabElement({ label: 'Plot', parent });
  const story = tabElement({ label: 'Story', parent });
  const getTabs = scenarioTabHelper([details, plot, story]);
  assert.deepEqual(Array.from(getTabs(['Details', 'Plot', 'Story'])), [details, plot, story]);
});

test('automatic tab discovery rejects isolated accessible tabs and site settings groups', () => {
  const lore = tabElement({ label: 'Lore', role: 'tab' });
  const settings = tabElement({ label: 'Settings', role: 'tab' });
  const getTabs = scenarioTabHelper([lore, settings]);
  assert.deepEqual(Array.from(getTabs(['Lore', 'Settings'])), []);
});

test('automatic tab discovery accepts a verified scenario tablist including its Settings tab', () => {
  const tablist = { querySelectorAll: () => [details, lore, settings] };
  const details = tabElement({ label: 'Details', role: 'tab', parent: tablist });
  const lore = tabElement({ label: 'Lore', role: 'tab', parent: tablist });
  const settings = tabElement({ label: 'Settings', role: 'tab', parent: tablist });
  for (const el of [details, lore, settings]) {
    el.closest = selector => selector.includes("tablist") ? tablist : null;
  }
  const getTabs = scenarioTabHelper([details, lore, settings]);
  assert.deepEqual(Array.from(getTabs(['Details', 'Lore', 'Settings'])), [details, lore, settings]);
});

test('scenario tab scan never closes pre-existing website settings or layout dialogs', () => {
  const start = source.indexOf('async function autoScrollAndOpenEntries(');
  const end = source.indexOf('// Lightweight readiness poll for tab content.', start);
  const code = source.slice(start, end);
  assert.match(code, /const modalsBeforeTab = new Set\(getVisibleModals\(\)\)/);
  assert.match(code, /getVisibleModals\(\)\.filter\(candidate => !modalsBeforeTab\.has\(candidate\)\)/);
  assert.doesNotMatch(code, /for \(const modal of getVisibleModals\(\)\)\s*\{/);
  assert.doesNotMatch(code, /for \(const m of getVisibleModals\(\)\) await closeVisibleModal/);
  assert.match(code, /for \(const modal of getVisibleModals\(\)\.filter\(candidate => !modalsBeforeTab\.has\(candidate\)\)\)/);
});


test('single-page scan never closes or dismisses a pre-existing site modal', () => {
  const start = source.indexOf('async function autoScrollAndOpenEntries(');
  const end = source.indexOf('// FictionLab\'s Lore tab', start);
  const code = source.slice(start, end);
  assert.match(code, /if \(!isChatPage && foundTabs\.length >= 2 && getVisibleModals\(\)\.length === 0\)/);
  assert.match(code, /never close or dismiss it/);
  assert.doesNotMatch(code, /for \(const modal of getVisibleModals\(\)\)\s*\{[\s\S]*?closeVisibleModal\(modal, sleep\)/);
});

test('scenario tab discovery ignores controls inside site dialogs and paywalls', () => {
  const start = source.indexOf('function getScenarioEditorTabs(');
  const end = source.indexOf('async function autoScrollAndOpenEntries(', start);
  const code = source.slice(start, end);
  assert.match(code, /\[role='dialog'\], \[aria-modal='true'\]/);
});
