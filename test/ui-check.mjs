/* Component mount check for the dsh-travel-planner client bundle using real React + jsdom.
 * Catches settings-page/effect regressions; not a substitute for checking the live DSH page. */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { JSDOM } from 'jsdom';

const pluginDir = dirname(dirname(fileURLToPath(import.meta.url)));
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Node = dom.window.Node;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const errors = [];
console.error = (...args) => { errors.push(args.map(a => (a && a.stack) ? a.stack : String(a)).join(' ')); };
function assertNoErrors(label) {
  assert.deepEqual(errors, [], label + ' produced console errors: ' + errors.join('\n'));
}

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');

let stored = { departureCity: '杭州', budget: 'comfort', pace: 'balanced', nextStepTip: true, installTravelPlan: true, installMeituan: false };
const saved = [];
dom.window.fetch = async (url, init = {}) => {
  assert.equal(url, '/api/dsh-travel-planner/settings');
  if (init.method === 'POST') {
    const body = JSON.parse(init.body);
    saved.push(body.patch);
    stored = { ...stored, ...body.patch };
  }
  return { ok: true, json: async () => ({ ok: true, values: stored }) };
};
globalThis.fetch = dom.window.fetch;

let loaded;
dom.window.__ModuleLoader__ = { load(def) { loaded = def; } };
dom.window.eval(readFileSync(pluginDir + '/client.js', 'utf8'));
assert.equal(loaded.id, 'dsh-travel-planner');
const plugin = loaded.factory(name => { if (name === 'react') return React; throw new Error('unexpected require: ' + name); });
assert.deepEqual(plugin.inject, []);

const registered = [];
const ctx = {
  slots: {
    inject(name, cb) {
      assert.ok(['settings.section', 'settings.section.icon'].includes(name), 'unexpected slot: ' + name);
      return cb();
    },
    register(options, component) {
      registered.push({ options, component });
      return () => {};
    },
  },
};
await act(async () => { plugin.apply(ctx); });
assertNoErrors('apply');
assert.equal(registered.length, 2);
const section = registered.find(r => r.options.name === 'settings.section');
const icon = registered.find(r => r.options.name === 'settings.section.icon');
assert.ok(section && icon && section.options.id === icon.options.id);
assert.equal(section.options.id, 'dsh-travel-planner.settings');
assert.equal(section.options.label(), '旅行规划');
assert.equal(typeof section.component, 'function');
assert.ok(dom.window.document.getElementById('dtp-settings-css'));

const host = dom.window.document.createElement('div');
dom.window.document.body.appendChild(host);
const root = createRoot(host);
const SettingsPage = section.component;
await act(async () => { root.render(React.createElement(SettingsPage)); });
assert.ok(host.textContent.includes('旅行规划'));
assert.ok(host.textContent.includes('常用出发城市'));
assert.ok(host.textContent.includes('默认预算档位'));
const inputs = [...host.querySelectorAll('input')];
const city = inputs.find(i => i.type === 'text');
assert.equal(city.value, '杭州');
const saveButton = [...host.querySelectorAll('button')].find(b => b.textContent.includes('保存'));
assert.ok(saveButton);

await act(async () => {
  Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(city, '苏州');
  city.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
});
await act(async () => { saveButton.click(); });
assert.equal(saved.length, 1);
assert.equal(saved[0].departureCity, '苏州');
assert.ok(host.textContent.includes('已保存'));
assert.equal(dom.window.__DSH_TRAVEL_SETTINGS__.departureCity, '苏州');
assertNoErrors('settings page');
await act(async () => { root.unmount(); });
console.log('TRAVEL UI CHECK PASSED');
