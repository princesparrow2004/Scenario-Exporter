'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'AI_Scenario_Exporter_v6.1.user.js'), 'utf8');

function extract(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, 'Could not find source block: ' + startMarker);
  return source.slice(start, end).trim();
}

function getSiteConfig(hostname) {
  const fn = extract('function getSiteConfig()', 'const SITE = getSiteConfig();');
  return vm.runInNewContext('(function(){' + fn + '; return getSiteConfig();})()', {
    window: { location: { hostname } }
  });
}

function resolveImage(hostname, origin, pathValue, keyHint = '') {
  const config = getSiteConfig(hostname);
  const fn = extract('function resolveCdnUrl(', 'function imageLabelPrefix(');
  return vm.runInNewContext('(function(SITE, window){' + fn + '; return resolveCdnUrl;})', {})(
    config, { location: { origin } }
  )(pathValue, keyHint);
}

function targetId(url) {
  const fn = extract('function getTargetEntityId()', 'function getEntityKey()');
  return vm.runInNewContext('(function(window){' + fn + '; return getTargetEntityId;})', { URL })(
    { location: { href: url } }
  )();
}

function isChatPage(url) {
  const parsed = new URL(url);
  const fn = extract('function isChatPageCheck()', 'let lastEntityKey =');
  return vm.runInNewContext('(function(window){' + fn + '; return isChatPageCheck;})', {})(
    { location: { hostname: parsed.hostname, pathname: parsed.pathname } }
  )();
}

const platforms = [
  {
    name: 'FictionLab',
    host: 'fictionlab.ai',
    url: 'https://fictionlab.ai/chat/fl-demo',
    asset: 'characters/wayfinder.png',
    hint: '',
    resolved: 'https://fictionlab.ai/image-cdn/characters/wayfinder.png'
  },
  {
    name: 'AI Dungeon',
    host: 'play.aidungeon.com',
    url: 'https://play.aidungeon.com/adventure/ad-demo',
    asset: '/assets/wayfinder.png',
    hint: '',
    resolved: 'https://play.aidungeon.com/assets/wayfinder.png'
  },
  {
    name: 'Character.AI',
    host: 'character.ai',
    url: 'https://character.ai/chat/ca-demo',
    asset: 'uploaded/wayfinder.png',
    hint: 'avatar_file_name',
    resolved: 'https://characterai.io/i/400/static/avatars/uploaded/wayfinder.png'
  },
  {
    name: 'JanitorAI',
    host: 'janitorai.com',
    url: 'https://janitorai.com/chat/ja-demo',
    asset: 'bot-avatars/wayfinder.png',
    hint: '',
    resolved: 'https://ella.janitorai.com/bot-avatars/wayfinder.png'
  },
  {
    name: 'DreamGen',
    host: 'dreamgen.com',
    url: 'https://dreamgen.com/chat/dg-demo',
    asset: '/assets/wayfinder.png',
    hint: '',
    resolved: 'https://dreamgen.com/assets/wayfinder.png'
  }
];

for (const platform of platforms) {
  test(platform.name + ': selects the correct site identity and export label', () => {
    const config = getSiteConfig(platform.host);
    assert.equal(config.name, platform.name);
    assert.match(config.label, /Export/);
    assert.ok(config.color);
  });

  test(platform.name + ': resolves its representative image path', () => {
    assert.equal(
      resolveImage(platform.host, new URL(platform.url).origin, platform.asset, platform.hint),
      platform.resolved
    );
  });

  test(platform.name + ': keeps target IDs from query strings', () => {
    assert.equal(targetId(platform.url + '?scenario=demo-42'), 'demo-42');
  });

  test(platform.name + ': chat URL is recognized for DOM message capture', () => {
    assert.equal(isChatPage(platform.url), true);
  });
}

test('all platforms preserve already absolute and protocol-relative image URLs', () => {
  for (const platform of platforms) {
    assert.equal(
      resolveImage(platform.host, new URL(platform.url).origin, 'https://cdn.example.test/world.png'),
      'https://cdn.example.test/world.png'
    );
    assert.equal(
      resolveImage(platform.host, new URL(platform.url).origin, '//cdn.example.test/world.png'),
      'https://cdn.example.test/world.png'
    );
  }
});

test('all platforms reject unsafe image URL schemes', () => {
  for (const platform of platforms) {
    for (const value of ['data:image/png;base64,AAAA', 'blob:https://example.test/id', 'javascript:alert(1)', '']) {
      assert.equal(resolveImage(platform.host, new URL(platform.url).origin, value), '');
    }
  }
});

test('the common export payload retains all shared data sections', () => {
  const payload = extract('function buildPayload()', 'function updateBtn()');
  const required = [
    'exportMeta', 'fullLoreAndCharacters', 'openedModalLore', 'resolvedImages',
    'streamedMessages', 'domMessages', 'domChatTurns', 'domSnapshot',
    'tabsData', 'scenarioRoot', 'apiPackets'
  ];
  for (const key of required) assert.ok(payload.includes(key), 'Missing payload section: ' + key);
  assert.match(payload, /site:\\s*SITE\.name/);
});

test('site matching does not silently fall through for any supported root host', () => {
  for (const host of ['fictionlab.ai', 'play.aidungeon.com', 'character.ai', 'janitorai.com', 'dreamgen.com']) {
    assert.notEqual(getSiteConfig(host).name, 'AISite', 'Unrecognized supported host: ' + host);
  }
});

test('unknown hosts retain the neutral fallback profile', () => {
  assert.equal(getSiteConfig('example.test').name, 'AISite');
});
