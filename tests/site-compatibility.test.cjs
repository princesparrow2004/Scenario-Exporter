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
function runSiteConfig(hostname) {
  const code = block('function getSiteConfig()', 'const SITE = getSiteConfig();');
  return vm.runInNewContext('(function(){' + code + '; return getSiteConfig();})()', {
    window: { location: { hostname } }
  });
}
function runCdnResolver(hostname, origin, rawPath, keyHint = '') {
  const config = runSiteConfig(hostname);
  const code = block('function resolveCdnUrl(', 'function imageLabelPrefix(');
  const resolver = vm.runInNewContext('(function(SITE,window){' + code + '; return resolveCdnUrl;})', {});
  return resolver(config, { location: { origin } })(rawPath, keyHint);
}

const sites = [
  { name: 'FictionLab', host: 'fictionlab.ai', url: 'https://fictionlab.ai/?scenario=fl-123', image: ['characters/hero.png', '', 'https://fictionlab.ai/image-cdn/characters/hero.png'] },
  { name: 'AIDungeon', host: 'play.aidungeon.com', url: 'https://play.aidungeon.com/adventure/ad-123', image: ['/images/hero.png', '', 'https://play.aidungeon.com/images/hero.png'] },
  { name: 'CharacterAI', host: 'character.ai', url: 'https://character.ai/c/ca-123', image: ['uploaded/avatar.png', 'avatar_file_name', 'https://characterai.io/i/400/static/avatars/uploaded/avatar.png'] },
  { name: 'JanitorAI', host: 'janitorai.com', url: 'https://janitorai.com/characters/ja-123', image: ['bot-avatars/avatar.png', '', 'https://ella.janitorai.com/bot-avatars/avatar.png'] },
  { name: 'DreamGen', host: 'dreamgen.com', url: 'https://dreamgen.com/role-playing/dg-123', image: ['/images/world.png', '', 'https://dreamgen.com/images/world.png'] }
];

for (const site of sites) {
  test(site.name + ': hostname resolves to the correct exporter profile', () => {
    const config = runSiteConfig(site.host);
    assert.equal(config.name, site.name);
    assert.ok(config.label.includes('Export'));
    assert.ok(config.color);
  });

  test(site.name + ': supported userscript match and target page URL are represented', () => {
    const metadata = source.slice(0, source.indexOf('// ==/UserScript=='));
    const domain = site.name === 'AIDungeon' ? 'aidungeon.com' : site.host.replace(/^play\./, '');
    assert.match(metadata, new RegExp('@match\\s+\\*:\\/\\/\\*\\.' + domain.replaceAll('.', '\\.') + '\\/\\*'));
    assert.ok(site.url.startsWith('https://'));
  });

  test(site.name + ': representative avatar/image URL resolves without losing the asset path', () => {
    const [raw, hint, expected] = site.image;
    assert.equal(runCdnResolver(site.host, new URL(site.url).origin, raw, hint), expected);
  });
}

test('all five site profiles preserve absolute and protocol-relative image URLs', () => {
  for (const site of sites) {
    assert.equal(runCdnResolver(site.host, new URL(site.url).origin, 'https://cdn.example.test/a.png'), 'https://cdn.example.test/a.png');
    assert.equal(runCdnResolver(site.host, new URL(site.url).origin, '//cdn.example.test/a.png'), 'https://cdn.example.test/a.png');
  }
});

test('all five site profiles reject unsafe and non-displayable image schemes', () => {
  for (const site of sites) {
    for (const value of ['data:image/png;base64,AAAA', 'blob:https://example.test/id', 'javascript:alert(1)', '']) {
      assert.equal(runCdnResolver(site.host, new URL(site.url).origin, value), '');
    }
  }
});

test('all five site profiles expose the common scenario export contract', () => {
  const expected = ['exportMeta', 'fullLoreAndCharacters', 'openedModalLore', 'resolvedImages',
    'streamedMessages', 'domMessages', 'domChatTurns', 'domSnapshot', 'tabsData', 'scenarioRoot', 'apiPackets'];
  const payloadCode = block('function buildPayload()', 'function updateBtn()');
  for (const key of expected) assert.ok(payloadCode.includes(key), 'missing export field: ' + key);
  assert.match(payloadCode, /site:\\s*SITE\.name/);
});
