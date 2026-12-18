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
