'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'AI_Scenario_Exporter_v6.2.user.js'), 'utf8');

function extract(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, 'missing source block: ' + startMarker);
  return source.slice(start, end);
}

function safetyHarness(options = {}) {
  const clickLog = [];
  const warnings = [];
  const store = { warnings };
  const context = {
    SITE: options.site || {
      name: 'FictionLab',
      clickPolicy: {
        allowClick: ['tab', 'lore-filter', 'lore-card', 'lore-entry', 'modal-close', 'expander'],
        neverClick: ['form-submit', 'logout-url', 'delete-url', 'checkout-url']
      }
    },
    DANGEROUS_CLICK_WORDS: /save|update|delete|remove|publish|submit|create|start|generate|send|post|confirm|log\s*out|sign\s*out|buy|upgrade|subscribe|clear|reset/i,
    ENABLE_EXPLORATORY_CLICKS: options.enabled === true,
    DRY_RUN: options.dryRun === true,
    clickLog,
    requestWarnings: new Set(),
    store,
    console: { info() {}, warn() {} }
  };
  const clickCode = extract('function clickSelector(', 'function noteRequest(');
  const requestCode = extract('function sanitizeRecordedUrl(', 'function quickHash(');
  const requestHelpers = extract('function noteRequest(', 'function quickHash(');
  const helpers = vm.runInNewContext(
    '(function(){' + requestCode + clickCode + requestHelpers + '; return { safeClick, shouldBlockDuringExport, noteRequest, sanitizeRecordedUrl }; })()',
    context
  );
  return { ...helpers, clickLog, warnings };
}

function mockElement({ text = '', tagName = 'BUTTON', type = '', href = '', attrs = {}, inForm = false } = {}) {
  let clickCount = 0;
  return {
    tagName,
    id: '',
    className: '',
    classList: [],
    innerText: text,
    textContent: text,
    attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })),
    href,
    get clickCount() { return clickCount; },
    click() { clickCount++; },
    getAttribute(name) {
      if (name === 'type') return type || attrs.type || null;
      if (name === 'href') return href || attrs.href || null;
      return attrs[name] ?? null;
    },
    closest(selector) { return selector === 'form' && inForm ? {} : null; }
  };
}

test('safeClick blocks Save and Delete controls before invoking click', () => {
  const h = safetyHarness({ enabled: true });
  const save = mockElement({ text: 'Save changes' });
  const del = mockElement({ text: 'Delete scenario' });
  assert.equal(h.safeClick(save, 'expander'), false);
  assert.equal(h.safeClick(del, 'expander'), false);
  assert.equal(save.clickCount, 0);
  assert.equal(del.clickCount, 0);
  assert.equal(h.clickLog[0].outcome, 'blocked-by-word-list');
  assert.equal(h.clickLog[1].outcome, 'blocked-by-word-list');
});

test('dangerous words are scoped to generic expanders and modal close controls', () => {
  const h = safetyHarness({ enabled: true });
  const loreCard = mockElement({ text: 'Start the Northern Kingdom story' });
  const tab = mockElement({ text: 'Start' });
  const expander = mockElement({ text: 'Start' });
  assert.equal(h.safeClick(loreCard, 'lore-card'), true);
  assert.equal(h.safeClick(tab, 'tab'), true);
  assert.equal(h.safeClick(expander, 'expander'), false);
  assert.equal(loreCard.clickCount, 1);
  assert.equal(tab.clickCount, 1);
  assert.equal(expander.clickCount, 0);
});

test('master switch disables generic expanders but leaves tabs and lore hydration available', () => {
  const h = safetyHarness({ enabled: false });
  const expander = mockElement({ text: 'View all' });
  const tab = mockElement({ text: 'Lore' });
  const lore = mockElement({ text: 'A lore entry' });
  assert.equal(h.safeClick(expander, 'expander'), false);
  assert.equal(h.safeClick(tab, 'tab'), true);
  assert.equal(h.safeClick(lore, 'lore-card'), true);
  assert.equal(expander.clickCount, 0);
  assert.equal(tab.clickCount, 1);
  assert.equal(lore.clickCount, 1);
});

test('safeClick blocks submit controls, form submitters and dangerous URLs', () => {
  const h = safetyHarness({ enabled: true });
  const submit = mockElement({ text: 'Continue', type: 'submit' });
  const implicitSubmit = mockElement({ text: 'Continue', inForm: true });
  const checkout = mockElement({ tagName: 'A', text: 'Continue', href: 'https://example.test/checkout' });
  const logout = mockElement({ tagName: 'A', text: 'Account', href: 'https://example.test/logout' });
  for (const el of [submit, implicitSubmit, checkout, logout]) {
    assert.equal(h.safeClick(el, 'tab'), false);
    assert.equal(el.clickCount, 0);
  }
});

test('dryRun logs intended clicks without activating the element', () => {
  const h = safetyHarness({ enabled: true, dryRun: true });
  const tab = mockElement({ text: 'Details' });
  assert.equal(h.safeClick(tab, 'tab'), false);
  assert.equal(tab.clickCount, 0);
  assert.equal(h.clickLog[0].outcome, 'dry-run');
});

test('request-level guard blocks FictionLab scenario views and edit endpoint regardless of method', () => {
  const h = safetyHarness();
  assert.equal(h.shouldBlockDuringExport('https://fictionlab.ai/api/scenario/view/abc'), true);
  assert.equal(h.shouldBlockDuringExport('https://fictionlab.ai/api/edit-scenario'), true);
  assert.equal(h.shouldBlockDuringExport('https://fictionlab.ai/api/scenario/details/abc'), false);
});

test('recorded URLs redact token query values', () => {
  const h = safetyHarness();
  assert.equal(
    h.sanitizeRecordedUrl('https://fictionlab.ai/api/data?id=4&token=secret-value&mode=full'),
    'https://fictionlab.ai/api/data?id=4&token=[REDACTED]&mode=full'
  );
});

test('request warnings flag non-GET and edit endpoints', () => {
  const h = safetyHarness();
  h.noteRequest('POST', 'https://fictionlab.ai/api/read?token=hidden', false);
  h.noteRequest('GET', 'https://fictionlab.ai/api/edit-scenario?token=hidden', false);
  assert.equal(h.warnings.length, 2);
  assert.ok(h.warnings.every(w => !w.includes('hidden')));
});

test('each supported site has an independent click policy', () => {
  const configCode = extract('function getSiteConfig()', 'const SITE = getSiteConfig();');
  const getConfig = hostname => vm.runInNewContext(
    '(function(){ const window = { location: { hostname: ' + JSON.stringify(hostname) + ' } }; ' + configCode + '; return getSiteConfig(); })()'
  );
  const hosts = [
    ['fictionlab.ai', 'FictionLab'],
    ['play.aidungeon.com', 'AIDungeon'],
    ['character.ai', 'CharacterAI'],
    ['janitorai.com', 'JanitorAI'],
    ['dreamgen.com', 'DreamGen']
  ];
  const configs = hosts.map(([host, name]) => {
    const config = getConfig(host);
    assert.equal(config.name, name);
    assert.ok(config.clickPolicy.allowClick.includes('tab'));
    assert.ok(config.clickPolicy.allowClick.includes('lore-card'));
    assert.ok(config.clickPolicy.neverClick.includes('form-submit'));
    assert.ok(config.clickPolicy.neverClick.includes('delete-url'));
    return config;
  });
  for (let i = 0; i < configs.length; i++) {
    for (let j = i + 1; j < configs.length; j++) {
      assert.notStrictEqual(configs[i].clickPolicy, configs[j].clickPolicy);
      assert.notStrictEqual(configs[i].clickPolicy.allowClick, configs[j].clickPolicy.allowClick);
      assert.notStrictEqual(configs[i].clickPolicy.neverClick, configs[j].clickPolicy.neverClick);
    }
  }
});
