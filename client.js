/* dsh-travel-planner client half: DIY settings page at "设置 → 旅行规划". */
window.__ModuleLoader__.load({
  id: 'dsh-travel-planner',
  factory(require) {
    let React;
    try { React = require('react'); } catch (error) { React = null; }
    if (!React || typeof React.createElement !== 'function') return { inject: [], apply() {} };

    const SETTINGS_URL = '/api/dsh-travel-planner/settings';
    const SETTINGS_EVENT = 'dsh-travel-planner:settings';
    const SECTION_ID = 'dsh-travel-planner.settings';
    const DEFAULTS = {
      departureCity: '', budget: 'ask', pace: 'ask',
      nextStepTip: true, installTravelPlan: true, installMeituan: true,
    };

    const CSS = `
.dtp-settings{display:flex;flex-direction:column;gap:14px;max-width:760px;color:var(--dsw-fg,var(--text-color,#222));font-size:13px;line-height:1.6}
.dtp-settings h2{margin:0;font-size:17px;font-weight:600}
.dtp-settings .dtp-intro{margin:0;opacity:.72;font-size:12px}
.dtp-card{border:1px solid var(--dsw-border,rgba(128,128,128,.22));border-radius:10px;padding:12px 14px;background:var(--dsw-bg-secondary,rgba(127,127,127,.05))}
.dtp-card h3{margin:0 0 8px;font-size:13px;font-weight:600}
.dtp-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 0;border-top:1px solid var(--dsw-border,rgba(128,128,128,.14))}
.dtp-row:first-of-type{border-top:0}
.dtp-row small{display:block;opacity:.6;font-size:11px;line-height:1.4}
.dtp-row input[type=text],.dtp-row select{min-width:150px;padding:4px 8px;border:1px solid var(--dsw-border,rgba(128,128,128,.3));border-radius:6px;background:var(--dsw-bg,transparent);color:inherit;font:inherit}
.dtp-row input[type=checkbox]{accent-color:var(--dsw-accent,#4c8bf5)}
.dtp-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dtp-btn{padding:6px 14px;border:1px solid var(--dsw-border,rgba(128,128,128,.3));border-radius:7px;background:var(--dsw-bg,transparent);color:inherit;cursor:pointer;font:inherit}
.dtp-btn.primary{background:var(--dsw-accent,#4c8bf5);border-color:transparent;color:#fff}
.dtp-btn:disabled{opacity:.5;cursor:default}
.dtp-msg{font-size:12px;opacity:.8}
.dtp-msg.error{color:#d9534f;opacity:1}
.dtp-icon{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;font-size:11px;font-weight:700;border-radius:4px;background:var(--dsw-accent,#4c8bf5);color:#fff}
`;

    function currentSettings() {
      const live = typeof window !== 'undefined' ? window.__DSH_TRAVEL_SETTINGS__ : null;
      return live && typeof live === 'object' ? { ...DEFAULTS, ...live } : { ...DEFAULTS };
    }

    function applySettings(values) {
      if (typeof window !== 'undefined') {
        window.__DSH_TRAVEL_SETTINGS__ = { ...DEFAULTS, ...values };
        try { window.dispatchEvent(new CustomEvent(SETTINGS_EVENT, { detail: window.__DSH_TRAVEL_SETTINGS__ })); } catch (ignored) {}
      }
      return currentSettings();
    }

    async function loadSettings() {
      try {
        const res = await fetch(SETTINGS_URL, { credentials: 'same-origin', cache: 'no-store' });
        const data = await res.json();
        if (data && data.ok && data.values) return applySettings(data.values);
      } catch (ignored) {}
      return currentSettings();
    }

    async function saveSettings(patch) {
      try {
        const res = await fetch(SETTINGS_URL, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ patch }),
        });
        const data = await res.json();
        if (data && data.ok && data.values) return { ok: true, values: applySettings(data.values), rejected: [] };
        return { ok: false, values: currentSettings(), rejected: data?.rejected || ['保存失败。'] };
      } catch (error) {
        return { ok: false, values: currentSettings(), rejected: [String(error?.message || error)] };
      }
    }

    const h = React.createElement;
    const { useEffect, useState } = React;

    function TravelSettingsPage() {
      const [draft, setDraft] = useState(currentSettings);
      const [status, setStatus] = useState('');
      const [error, setError] = useState('');
      const [busy, setBusy] = useState(false);

      useEffect(() => {
        let alive = true;
        loadSettings().then((values) => { if (alive) setDraft(values); });
        const onChange = (event) => { if (alive && event?.detail) setDraft({ ...DEFAULTS, ...event.detail }); };
        window.addEventListener(SETTINGS_EVENT, onChange);
        return () => { alive = false; window.removeEventListener(SETTINGS_EVENT, onChange); };
      }, []);

      const patch = (key, value) => {
        setDraft((prev) => ({ ...prev, [key]: value }));
        setStatus(''); setError('');
      };
      const save = async () => {
        setBusy(true); setStatus(''); setError('');
        const result = await saveSettings({
          departureCity: draft.departureCity,
          budget: draft.budget,
          pace: draft.pace,
          nextStepTip: draft.nextStepTip,
          installTravelPlan: draft.installTravelPlan,
          installMeituan: draft.installMeituan,
        });
        setBusy(false);
        if (result.ok) { setDraft(result.values); setStatus('已保存'); }
        else setError(result.rejected.join('；'));
      };
      const reset = async () => {
        setBusy(true); setStatus(''); setError('');
        const result = await saveSettings({ ...DEFAULTS });
        setBusy(false);
        if (result.ok) { setDraft(result.values); setStatus('已恢复默认'); }
        else setError(result.rejected.join('；'));
      };
      const switchRow = (label, hint, key) => h('label', { className: 'dtp-row' },
        h('span', null, label, hint ? h('small', null, hint) : null),
        h('input', { type: 'checkbox', checked: Boolean(draft[key]), onChange: (e) => patch(key, e.target.checked) }));

      return h('div', { className: 'dtp-settings' },
        h('h2', null, '旅行规划'),
        h('p', { className: 'dtp-intro' }, '常用出发地与默认偏好只在用户没明确说明时作为假设使用，并会在方案开头标明；不会覆盖当次对话里的要求。技能开关与提示注入在插件重新加载后生效。'),
        h('div', { className: 'dtp-card' },
          h('h3', null, '默认偏好'),
          h('label', { className: 'dtp-row' },
            h('span', null, '常用出发城市', h('small', null, '留空则每次询问，不擅自假设')),
            h('input', { type: 'text', maxLength: 32, placeholder: '如 杭州', value: draft.departureCity, onChange: (e) => patch('departureCity', e.target.value) })),
          h('label', { className: 'dtp-row' },
            h('span', null, '默认预算档位'),
            h('select', { value: draft.budget, onChange: (e) => patch('budget', e.target.value) },
              h('option', { value: 'ask' }, '每次询问'),
              h('option', { value: 'economy' }, '经济型'),
              h('option', { value: 'comfort' }, '舒适型'),
              h('option', { value: 'premium' }, '品质型'))),
          h('label', { className: 'dtp-row' },
            h('span', null, '默认出行节奏'),
            h('select', { value: draft.pace, onChange: (e) => patch('pace', e.target.value) },
              h('option', { value: 'ask' }, '每次询问'),
              h('option', { value: 'relaxed' }, '轻松（少转场）'),
              h('option', { value: 'balanced' }, '适中'),
              h('option', { value: 'packed' }, '紧凑（多点位）'))),
          switchRow('回答末尾附「下一轮建议」', '提示下一步最值得确认或补齐的内容', 'nextStepTip')),
        h('div', { className: 'dtp-card' },
          h('h3', null, '技能（重载插件后生效）'),
          switchRow('行程规划技能 travel-plan', '真实数据核验 + 分日方案 + 离线报告', 'installTravelPlan'),
          switchRow('美团酒旅技能 meituan-travel', '酒店 / 门票 / 机票等官方 CLI 查询', 'installMeituan')),
        h('div', { className: 'dtp-actions' },
          h('button', { className: 'dtp-btn primary', onClick: save, disabled: busy }, busy ? '保存中…' : '保存'),
          h('button', { className: 'dtp-btn', onClick: reset, disabled: busy }, '恢复默认'),
          status ? h('span', { className: 'dtp-msg', role: 'status' }, status) : null,
          error ? h('span', { className: 'dtp-msg error', role: 'alert' }, error) : null));
    }

    function apply(ctx) {
      try {
        if (!ctx || !ctx.slots || typeof ctx.slots.inject !== 'function' || typeof ctx.slots.register !== 'function') return;
        if (typeof document !== 'undefined' && !document.getElementById('dtp-settings-css')) {
          const style = document.createElement('style');
          style.id = 'dtp-settings-css';
          style.textContent = CSS;
          document.head.appendChild(style);
        }
        loadSettings();
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: SECTION_ID,
          order: 55,
          label: () => '旅行规划',
          locale: 'dsh-travel-planner',
        }, TravelSettingsPage));
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: SECTION_ID,
          order: 55,
          label: () => '旅行规划',
          locale: 'dsh-travel-planner',
        }, () => h('span', { className: 'dtp-icon', 'aria-hidden': 'true' }, '旅')));
      } catch (error) {
        try { console.error('dsh-travel-planner: client apply failed', error); } catch (ignored) {}
      }
    }

    return { inject: [], apply };
  },
});
