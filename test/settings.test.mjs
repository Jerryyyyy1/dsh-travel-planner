import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ROUTE, DEFAULTS, settingsPath, readSettings,
  normalizePatch, saveSettings, handleSettings, registerSettingsApi,
} from '../src/settings-api.mjs';

async function withTempHome(fn) {
  const previous = process.env.DSH_HOME;
  const home = mkdtempSync(join(tmpdir(), 'dsh-travel-settings-'));
  process.env.DSH_HOME = home;
  try {
    return await fn(home);
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previous;
    rmSync(home, { recursive: true, force: true });
  }
}

function request(method, body, headers = {}) {
  return new Request('http://127.0.0.1:3080' + ROUTE, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test('defaults and damaged or partial settings files fall back safely', () => {
  return withTempHome((home) => {
    assert.equal(settingsPath(), join(home, 'plugin-settings', 'dsh-travel-planner.json'));
    assert.deepEqual(readSettings(), DEFAULTS);
    const path = settingsPath();
    mkdirSync(join(home, 'plugin-settings'), { recursive: true });
    writeFileSync(path, '{not-json', 'utf8');
    assert.deepEqual(readSettings(), DEFAULTS);
    writeFileSync(path, JSON.stringify({ departureCity: ' 杭州\n', budget: 'bogus', nextStepTip: false }), 'utf8');
    const values = readSettings();
    assert.equal(values.departureCity, '杭州');
    assert.equal(values.budget, 'ask');
    assert.equal(values.nextStepTip, false);
  });
});

test('normalizePatch validates enums, strings and booleans', () => {
  const ok = normalizePatch({
    departureCity: ' 上海\r\n浦东 ', budget: 'comfort', pace: 'relaxed',
    installMeituan: false, unknown: 1,
  });
  assert.equal(ok.ok, false);
  assert.equal(ok.rejected.length, 1);
  assert.equal(ok.values.departureCity, '上海 浦东');
  assert.equal(ok.values.budget, 'comfort');
  assert.equal(ok.values.pace, 'relaxed');
  assert.equal(ok.values.installMeituan, false);
  assert.equal(normalizePatch({ budget: 'luxury' }).ok, false);
  assert.equal(normalizePatch({ nextStepTip: 'yes' }).ok, false);
  assert.equal(normalizePatch(null).ok, false);
});

test('saveSettings persists only valid patches', () => {
  return withTempHome(() => {
    assert.equal(saveSettings({ departureCity: '杭州', pace: 'balanced' }).ok, true);
    assert.equal(readSettings().departureCity, '杭州');
    assert.equal(readSettings().pace, 'balanced');
    assert.equal(saveSettings({ pace: 'invalid' }).ok, false);
    assert.equal(readSettings().pace, 'balanced');
  });
});

test('handleSettings serves GET/POST and rejects cross-site or unsupported calls', async () => {
  await withTempHome(async () => {
    const get = await handleSettings(request('GET'));
    assert.equal(get.status, 200);
    assert.equal((await get.json()).values.budget, 'ask');

    const post = await handleSettings(request('POST', { patch: { departureCity: '北京', budget: 'economy' } }, {
      'sec-fetch-site': 'same-origin', origin: 'http://127.0.0.1:3080', host: '127.0.0.1:3080',
    }));
    assert.equal(post.status, 200);
    assert.equal((await post.json()).values.departureCity, '北京');
    assert.equal(readSettings().budget, 'economy');

    assert.equal((await handleSettings(request('POST', { patch: { departureCity: '上海' } }, {
      'sec-fetch-site': 'cross-site',
    }))).status, 403);
    assert.equal(readSettings().departureCity, '北京');
    assert.equal((await handleSettings(request('DELETE'))).status, 405);
  });
});

test('registerSettingsApi registers the same-origin route via ctx.effect', () => {
  const registrations = [];
  registerSettingsApi({
    effect: (fn) => fn(),
    connection: { fetch: { register: (item) => registrations.push(item) } },
  });
  assert.equal(registrations.length, 1);
  assert.equal(registrations[0].path, ROUTE);
  assert.deepEqual(registrations[0].methods, ['GET', 'POST']);
  registerSettingsApi({});
});
