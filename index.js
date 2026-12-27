/**
 * Registers the travel-planning skills shipped in ./skills with ctx.skills.
 * Data access is provided by the MCP connections and the official Meituan CLI
 * skill in this same bundle; this host module only exposes instructions.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const name = 'dsh-travel-planner';
export const inject = ['skills'];

const SKILLS_ROOT = fileURLToPath(new URL('./skills/', import.meta.url));
const SKILL_DIRS = ['travel-plan', 'meituan-travel'];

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
  for (const dirName of SKILL_DIRS) {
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
  ctx.logger?.info?.('dsh-travel-planner: registered travel-plan and meituan-travel');
}
