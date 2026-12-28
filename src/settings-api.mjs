/**
 * dsh-travel-planner 偏好设置存取（主机端）。
 *
 * 设置落在 $DSH_HOME/plugin-settings/dsh-travel-planner.json（没有 DSH_HOME 时用 ~/.dsh），
 * 不污染插件目录。客户端通过同源 GET/POST /api/dsh-travel-planner/settings 读写；
 * 主机端读同一份文件决定注册哪些技能、以及是否在系统提示里注入默认旅行偏好。
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const ROUTE = '/api/dsh-travel-planner/settings';

export const BUDGETS = Object.freeze(['ask', 'economy', 'comfort', 'premium']);
export const PACES = Object.freeze(['ask', 'relaxed', 'balanced', 'packed']);

export const DEFAULTS = Object.freeze({
  departureCity: '',
  budget: 'ask',
  pace: 'ask',
  nextStepTip: true,
  installTravelPlan: true,
  installMeituan: true,
});

const KEYS = new Set(Object.keys(DEFAULTS));

export function settingsPath() {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh');
  return join(home, 'plugin-settings', 'dsh-travel-planner.json');
}

/** 只读已保存的值；任何损坏或缺失都回落到默认值，不让插件启动失败。 */
export function readSettings(path = settingsPath()) {
  const values = { ...DEFAULTS };
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return values;
    if (typeof raw.departureCity === 'string') {
      values.departureCity = raw.departureCity.replace(/[\r\n]+/g, ' ').trim().slice(0, 32);
    }
    if (BUDGETS.includes(raw.budget)) values.budget = raw.budget;
    if (PACES.includes(raw.pace)) values.pace = raw.pace;
    for (const key of ['nextStepTip', 'installTravelPlan', 'installMeituan']) {
      if (typeof raw[key] === 'boolean') values[key] = raw[key];
    }
  } catch {
    /* 文件不存在或 JSON 损坏时用默认值 */
  }
  return values;
}

/** 把客户端提交的 patch 规整为合法值；返回拒绝原因，不抛异常。 */
export function normalizePatch(patch, current = DEFAULTS) {
  const values = { ...current };
  const rejected = [];
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { ok: false, values, rejected: ['设置请求必须是对象。'] };
  }
  for (const [key, value] of Object.entries(patch)) {
    if (!KEYS.has(key)) {
      rejected.push(`未知设置项 ${key}`);
      continue;
    }
    if (key === 'departureCity') {
      if (typeof value !== 'string') rejected.push('出发城市必须是字符串。');
      else values.departureCity = value.replace(/[\r\n]+/g, ' ').trim().slice(0, 32);
    } else if (key === 'budget') {
      if (!BUDGETS.includes(value)) rejected.push('预算档位不合法。');
      else values.budget = value;
    } else if (key === 'pace') {
      if (!PACES.includes(value)) rejected.push('出行节奏不合法。');
      else values.pace = value;
    } else if (typeof value !== 'boolean') {
      rejected.push(`${key} 必须是布尔值。`);
    } else {
      values[key] = value;
    }
  }
  return { ok: rejected.length === 0, values, rejected };
}

export function saveSettings(patch, path = settingsPath()) {
  const current = readSettings(path);
  const result = normalizePatch(patch, current);
  if (!result.ok) return { ...result, path };
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, JSON.stringify(result.values, null, 2) + '\n', 'utf8');
  return { ...result, path };
}

/** 同源校验：拒绝跨站 POST，避免别的网页改本机偏好。 */
function isSameOrigin(request) {
  const site = request.headers?.get?.('sec-fetch-site');
  if (site === 'cross-site') return false;
  const origin = request.headers?.get?.('origin');
  if (!origin) return true;
  try {
    const from = new URL(origin);
    const host = request.headers?.get?.('host');
    return Boolean(host) && from.host === host && (from.protocol === 'http:' || from.protocol === 'https:');
  } catch {
    return false;
  }
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/** 挂到 ctx.connection.fetch.register 的路由处理器。 */
export async function handleSettings(request) {
  if (!isSameOrigin(request)) return json({ ok: false, rejected: ['跨站请求被拒绝。'] }, 403);
  const path = settingsPath();
  if (request.method === 'GET') {
    return json({ ok: true, values: readSettings(path), defaults: DEFAULTS, path });
  }
  if (request.method !== 'POST') return json({ ok: false, rejected: ['只支持 GET / POST。'] }, 405);
  let patch;
  try {
    const body = await request.json();
    patch = body?.patch;
  } catch {
    return json({ ok: false, rejected: ['请求体不是有效的 JSON。'] });
  }
  const result = saveSettings(patch, path);
  return json(result.ok
    ? { ok: true, values: result.values, path }
    : { ok: false, rejected: result.rejected, values: result.values, path });
}

export function registerSettingsApi(ctx) {
  if (!ctx || typeof ctx.connection?.fetch?.register !== 'function') return;
  ctx.effect(() => ctx.connection.fetch.register({
    path: ROUTE,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    handler: (request) => handleSettings(request),
  }), 'dsh-travel-planner: settings API');
}
