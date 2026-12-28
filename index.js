/**
 * Registers the travel-planning skills shipped in ./skills with ctx.skills.
 * Data access is provided by the MCP connections and the official Meituan CLI
 * skill in this same bundle; this host module exposes instructions and the
 * same-origin settings route behind "设置 → 旅行规划".
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSettings, registerSettingsApi } from './src/settings-api.mjs';

export const name = 'dsh-travel-planner';
export const inject = ['skills', 'systemPrompt'];

const SKILLS_ROOT = fileURLToPath(new URL('./skills/', import.meta.url));
const SKILL_DIRS = [
  { dir: 'travel-plan', setting: 'installTravelPlan' },
  { dir: 'meituan-travel', setting: 'installMeituan' },
];

const BUDGET_LABELS = { economy: '经济型', comfort: '舒适型', premium: '品质型' };
const PACE_LABELS = { relaxed: '轻松（少转场、多休息）', balanced: '适中', packed: '紧凑（多点位）' };

function preferenceText(settings) {
  const lines = [];
  if (settings.departureCity) {
    lines.push(`- 用户未指定出发地时，可先假设为「${settings.departureCity}」，并在方案最前面注明这是按默认偏好假设的，仍需用户确认。`);
  }
  if (settings.budget !== 'ask') {
    lines.push(`- 用户未指定预算时，默认按「${BUDGET_LABELS[settings.budget]}」估算，并写明估算假设与区间。`);
  }
  if (settings.pace !== 'ask') {
    lines.push(`- 用户未指定节奏时，默认按「${PACE_LABELS[settings.pace]}」安排每日点位与转场。`);
  }
  if (settings.nextStepTip) {
    lines.push('- 回答末尾给一句「下一轮建议」，指出下一步最值得确认或补齐的内容。');
  }
  if (!lines.length) return '';
  return '旅行规划默认偏好（来自「设置 → 旅行规划」，当次对话明确给出的信息优先）：\n' + lines.join('\n');
}

function parseFrontmatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return null;
  const fm = match[1];
  const get = (key) => {
    const line = fm.match(new RegExp('^' + key + ':\\s*(.+)$', 'm'));
    if (!line) return undefined;
    let value = line[1].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    return value;
  };
  return { name: get('name'), description: get('description'), whenToUse: get('whenToUse') };
}

export function apply(ctx) {
  registerSettingsApi(ctx);
  const settings = readSettings();
  for (const { dir: dirName, setting } of SKILL_DIRS) {
    if (!settings[setting]) continue;
    const dir = join(SKILLS_ROOT, dirName);
    const file = join(dir, 'SKILL.md');
    if (!existsSync(file)) {
      ctx.logger?.warn?.(`dsh-travel-planner: missing ${file}`);
      continue;
    }
    const text = readFileSync(file, 'utf8');
    const fm = parseFrontmatter(text);
    if (!fm?.name || !fm?.description) {
      ctx.logger?.warn?.(`dsh-travel-planner: ${dirName}/SKILL.md missing name/description`);
      continue;
    }
    const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
    const dispose = ctx.skills.register({
      name: fm.name,
      description: fm.description,
      ...(fm.whenToUse ? { whenToUse: fm.whenToUse } : {}),
      content: body,
      source: 'runtime',
      resourceBase: { kind: 'directory', path: dir },
    });
    if (typeof dispose === 'function') {
      ctx.on('dispose', () => {
        try {
          dispose();
        } catch {
          /* already disposed */
        }
      });
    }
  }
  const preferences = preferenceText(settings);
  if (preferences && typeof ctx.inject === 'function') {
    ctx.inject(['systemPrompt'], (scoped) => {
      const systemPrompt = scoped.systemPrompt;
      if (!systemPrompt || typeof systemPrompt.section !== 'function') return;
      scoped.effect(() => systemPrompt.section({
        name: 'travel:preferences',
        order: 9500,
        text: preferences,
        retirement: 'The travel-planning default preferences no longer apply.',
      }), 'dsh-travel-planner: default preferences');
    });
  }
  ctx.logger?.info?.('dsh-travel-planner: settings applied');
}
