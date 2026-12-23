// renderers/settings.js — 设置页面渲染
// 依赖：state、t、escapeHtml、$、_ico、renderSlot
// 以及 actions 回调：applyAndPersistLayout, renderView, applyTheme, showToast
// 注：updateLayoutWidth 为 window 箭头函数，直接用 window.updateLayoutWidth 调用

import { $, $$, escapeHtml, _ico } from '../utils/dom.js';

import { ALL_OPTIMIZERS, ALL_SCHEDULERS } from '../features/settingsOptions.js';

function optionPanel(key,label,values) {
  let saved = [];
  try { const parsed = JSON.parse(localStorage.getItem('sd-rescripts:visible-'+key)); if (Array.isArray(parsed)) saved = parsed; } catch {}
  const names = [...new Set([...values.map(v=>v?.value ?? v), ...saved].filter(v=>typeof v==='string' && v))];
  return `<details class="option-visibility"><summary>${label} · ${names.length} 项</summary>
    <p class="field-desc">只显示勾选项；不勾选时显示全部。保留当前值，不添加模型不支持的选项。</p>
    <button class="btn btn-outline btn-sm" type="button" data-clear="${key}">清空筛选</button>
    <div class="ws-multi" id="settings-${key}">${names.map(v=>`<label><input type="checkbox" value="${escapeHtml(v)}" ${saved.includes(v)?'checked':''}>${escapeHtml(v)}</label>`).join('')}</div></details>`;
}
export function createSettingsRenderer({ state, t, api, setLanguage, setStyleTheme, renderSlot, applyAndPersistLayout, renderView, applyTheme, setColorTheme, setAccentColor, showToast }) {
  return function(container) {
    const savedTbUrl = localStorage.getItem('sd-rescripts:tensorboard-url') || '';

    container.innerHTML = `
      <div class="form-container">
        <header class="section-title">
          <h2>${t('settings.title', state.lang)}</h2>
          <p>控制界面布局、训练 UI 配置等。</p>
        </header>

        <section class="form-section">
          <header class="section-header"><h3>界面布局</h3></header>
          <div class="section-content" style="display:block;">
            <div class="settings-row">
              <div>
                <label for="settings-language">界面语言</label></div><select id="settings-language"><option value="zh">简体中文</option><option value="en">English</option></select></div>
            <div class="settings-row"><div>
                <label>${t('settings.theme', state.lang)}</label>
                <p class="field-desc">配色方案：只控制颜色，不影响动效与组件表现。</p>
              </div>
              <select id="theme-select">
                <option value="dark" ${state.theme === 'dark' ? 'selected' : ''}>${t('settings.dark', state.lang)}</option>
                <option value="light" ${state.theme === 'light' ? 'selected' : ''}>${t('settings.light', state.lang)}</option>
                <option value="clay" ${state.theme === 'clay' ? 'selected' : ''}>${state.lang === 'zh' ? '薰衣草' : '💜 Lavender'}</option>
              </select>
            </div>
            <div class="settings-row accent-settings-row${state.theme === 'clay' ? ' is-disabled' : ''}">
              <div>
                <label>强调色</label>
                <p class="field-desc">${state.theme === 'clay' ? '⚠️ 薰衣草主题使用固定配色，不受强调色影响。' : '为深色 / 浅色主题指定高亮主色（按钮、链接、进度条等）。仅本地保存。'}</p>
              </div>
              <div class="accent-swatches" ${state.theme === 'clay' ? 'style="opacity:0.45;pointer-events:none"' : ''}>
                <button type="button" class="accent-swatch is-default ${(!state.accentColor || state.accentColor === 'default') ? 'active' : ''}" data-accent="default" title="跟随主题默认"></button>
                <button type="button" class="accent-swatch ${state.accentColor === 'purple' ? 'active' : ''}" data-accent="purple" style="background:#a855f7" title="紫色"></button>
                <button type="button" class="accent-swatch ${state.accentColor === 'pink' ? 'active' : ''}" data-accent="pink" style="background:#ec4899" title="粉色"></button>
                <button type="button" class="accent-swatch ${state.accentColor === 'red' ? 'active' : ''}" data-accent="red" style="background:#ef4444" title="红色"></button>
                <button type="button" class="accent-swatch ${state.accentColor === 'orange' ? 'active' : ''}" data-accent="orange" style="background:#f97316" title="橙色"></button>
                <button type="button" class="accent-swatch ${state.accentColor === 'amber' ? 'active' : ''}" data-accent="amber" style="background:#f59e0b" title="琥珀"></button>
                <button type="button" class="accent-swatch ${state.accentColor === 'emerald' ? 'active' : ''}" data-accent="emerald" style="background:#10b981" title="翠绿"></button>
                <button type="button" class="accent-swatch ${state.accentColor === 'cyan' ? 'active' : ''}" data-accent="cyan" style="background:#06b6d4" title="青色"></button>
                <button type="button" class="accent-swatch ${state.accentColor === 'blue' ? 'active' : ''}" data-accent="blue" style="background:#3b82f6" title="蓝色"></button>
                <button type="button" class="accent-swatch ${state.accentColor === 'slate' ? 'active' : ''}" data-accent="slate" style="background:#475569" title="灰蓝"></button>
              </div>
            </div>
            <div class="settings-row">
              <div>
                <label>风格主题</label>
                <p class="field-desc">表现效果：可与深色 / 浅色 / 薰衣草任意组合。<b>注意：液态玻璃（Glass）主题包含全局背景模糊与随机动态水波扩散效果，性能开销极大，如遇卡顿请切回经典。</b></p>
              </div>
              <select id="ui-theme-select">
                <option value="classic" ${(state.uiTheme || 'classic') === 'classic' ? 'selected' : ''}>经典</option>
                <option value="brutalist" ${state.uiTheme === 'brutalist' ? 'selected' : ''}>粗野</option>
                <option value="joy" ${state.uiTheme === 'joy' ? 'selected' : ''}>活泼</option>
                <option value="glass" ${state.uiTheme === 'glass' ? 'selected' : ''}>玻璃</option>
              </select>
            </div>
            <div class="settings-row">
              <div>
                <label>圆角模式</label>
                <p class="field-desc">开启后所有组件使用大圆角风格，关闭则使用默认方角。</p>
              </div>
              <label class="switch switch-compact">
                <input type="checkbox" id="rounded-ui-toggle" ${state.roundedUI ? 'checked' : ''}>
                <span class="slider round"></span>
              </label>
            </div>
            <div class="settings-row">
              <div>
                <label>标签栏竖排</label>
                <p class="field-desc">将顶部配置标签栏改为左侧竖向排列，适合宽屏或标签较多时使用。</p>
              </div>
              <label class="switch switch-compact">
                <input type="checkbox" id="vertical-tabs-toggle" ${state.verticalTabs ? 'checked' : ''}>
                <span class="slider round"></span>
              </label>
            </div>
            <div class="settings-row">
              <div>
                <label>配置页瀑布流模式</label>
                <p class="field-desc">开启后「配置」模块所有标签页的参数会在同一页中铺开，点击顶部标签会平滑滚动到对应分段。关闭后回到原本的分页式（每个标签栏一个页面）。</p>
              </div>
              <label class="switch switch-compact">
                <input type="checkbox" id="config-waterfall-toggle" ${state.configWaterfall ? 'checked' : ''}>
                <span class="slider round"></span>
              </label>
            </div>
            <div class="settings-row settings-sub-row ${state.configWaterfall ? '' : 'is-disabled'}">
              <div>
                <label>瀑布流紧凑双排</label>
                <p class="field-desc">仅在瀑布流模式开启时生效。把参数分段按左右两列排列，提高宽屏下的信息密度。</p>
              </div>
              <label class="switch switch-compact">
                <input type="checkbox" id="config-waterfall-two-column-toggle" ${state.configWaterfallTwoColumn ? 'checked' : ''} ${state.configWaterfall ? '' : 'disabled'}>
                <span class="slider round"></span>
              </label>
            </div>
            <div class="settings-row">
              <div>
                <label>方框式开关与聚合</label>
                <p class="field-desc">开启后布尔参数使用方框点选样式，且同一分段（模型、数据参数等）内的所有开关会聚集为一个紧凑区块；关闭后回到独立卡片 + 滑动开关。</p>
              </div>
              <label class="switch switch-compact">
                <input type="checkbox" id="compact-checkbox-switches-toggle" ${state.compactCheckboxSwitches ? 'checked' : ''}>
                <span class="slider round"></span>
              </label>
            </div>
            <div class="settings-row settings-slider-row">
              <label>左侧资源管理器宽度</label>
              <div class="settings-slider-control">
                <input type="range" id="navigator-width-slider" min="180" max="420" step="10" value="${state.navigatorWidth}">
                <strong id="navigator-width-value">${state.navigatorWidth}px</strong>
              </div>
            </div>
            <div class="settings-row settings-slider-row">
              <label>右侧参数预览宽度</label>
              <div class="settings-slider-control">
                <input type="range" id="json-width-slider" min="220" max="460" step="10" value="${state.jsonPanelWidth}">
                <strong id="json-width-value">${state.jsonPanelWidth}px</strong>
              </div>
            </div>
            <div class="settings-row">
              <label>布局重置</label>
              <button class="btn btn-outline btn-sm" type="button" id="reset-layout-btn">恢复默认</button>
            </div>
          </div>
        </section>

        <section class="form-section">
          <header class="section-header"><h3>训练 UI 设置</h3></header>
          <div class="section-content" style="display:block;">
            <div class="settings-row">
              <div>
                <label>TensorBoard 地址</label>
                <p class="field-desc">TensorBoard 地址，留空使用训练器管理的服务，填写后优先连接该地址。</p>
              </div>
              <input class="text-input" type="text" id="settings-tb-url" value="${escapeHtml(savedTbUrl)}" placeholder="http://127.0.0.1:6006" style="width:280px;">
            </div>
            <div class="settings-row">
              <label for="tb-auto">进入日志页时自动启动 TensorBoard</label><input type="checkbox" id="tb-auto" ${localStorage.getItem('sd-rescripts:tb-auto') !== 'false'?'checked':''}>
            </div>
            ${optionPanel('optimizers','可见优化器',[...ALL_OPTIMIZERS,...(state.backendConfigOptions?.optimizers || [])])}
            ${optionPanel('schedulers','可见学习率调度器',[...ALL_SCHEDULERS,...(state.backendConfigOptions?.schedulers || [])])}
            <div class="settings-row">
              <button class="btn btn-outline btn-sm" type="button" id="switch-legacy-ui-btn">切换到 Classic UI</button>
              <button class="btn btn-primary btn-sm" type="button" id="save-ui-settings-btn">保存训练 UI 设置</button>
            </div>
          </div>
        </section>

        ${renderSlot('settings.section')}
      </div>
    `;

    $('#settings-language').value = state.lang === 'en' ? 'en' : 'zh';
    $('#settings-language').onchange = e => setLanguage(e.target.value);
    for (const button of container.querySelectorAll('[data-clear]')) button.onclick = () => {
      for (const input of container.querySelectorAll(`#settings-${button.dataset.clear} input`)) input.checked = false;
    };
    $('#switch-legacy-ui-btn').onclick = async () => {
      if (!confirm('切换到训练器内置的 Classic UI 并刷新页面？')) return;
      try {
        const response = await api.activateUiProfile('community:lulynx-trainer-classic-ui');
        if (response.status === 'error' || response.success === false) throw Error(response.message || '切换失败');
        location.reload();
      } catch (error) { showToast(error.message); }
    };
    $('#theme-select')?.addEventListener('change', (e) => {
      if (typeof setColorTheme === 'function') setColorTheme(e.target.value, e);
      else { state.theme = e.target.value; localStorage.setItem('theme', state.theme); applyTheme(); }
      // 切换配色后重渲设置页：让强调色色板的禁用状态/备注文案随主题联动
      // （薰衣草主题不受强调色影响，需变灰并提示）

    });
    $('#ui-theme-select')?.addEventListener('change', (e) => { setStyleTheme(e.target.value, e); });
    $$('.accent-swatch')?.forEach((swatch) => {
      swatch.addEventListener('click', () => {
        const color = swatch.dataset.accent || 'default';
        if (typeof setAccentColor === 'function') setAccentColor(color);
        else { state.accentColor = color; localStorage.setItem('accentColor', color); applyTheme(); }
        $$('.accent-swatch')?.forEach((s) => s.classList.toggle('active', s === swatch));
      });
    });
    $('#rounded-ui-toggle')?.addEventListener('change', (e) => {
      state.roundedUI = e.target.checked; localStorage.setItem('roundedUI', state.roundedUI); applyTheme();
    });
    $('#vertical-tabs-toggle')?.addEventListener('change', (e) => {
      state.verticalTabs = e.target.checked; localStorage.setItem('verticalTabs', state.verticalTabs); applyTheme();
    });
    $('#config-waterfall-toggle')?.addEventListener('change', (e) => {
      state.configWaterfall = e.target.checked;
      localStorage.setItem('sd-rescripts:config-waterfall', state.configWaterfall ? 'true' : 'false');
      showToast(state.configWaterfall ? '已开启瀑布流模式' : '已关闭瀑布流模式');
      renderView('settings');
      // 当前如果正在配置页，立即生效；否则下次进入配置页生效
    });
    $('#config-waterfall-two-column-toggle')?.addEventListener('change', (e) => {
      state.configWaterfallTwoColumn = e.target.checked;
      localStorage.setItem('sd-rescripts:config-waterfall-two-column', state.configWaterfallTwoColumn ? 'true' : 'false');
      showToast(state.configWaterfallTwoColumn ? '已开启瀑布流紧凑双排' : '已关闭瀑布流紧凑双排');
    });
    $('#compact-checkbox-switches-toggle')?.addEventListener('change', (e) => {
      state.compactCheckboxSwitches = e.target.checked;
      localStorage.setItem('sd-rescripts:compact-checkbox-switches', state.compactCheckboxSwitches ? 'true' : 'false');
      showToast(state.compactCheckboxSwitches ? '已开启方框式开关聚合' : '已关闭方框式开关聚合');
      // 配置页下次进入时生效；若当前就在配置页，切回配置页即自动重渲染
    });
    $('#navigator-width-slider')?.addEventListener('input', (e) => window.updateLayoutWidth('navigator', e.target.value, false));
    $('#navigator-width-slider')?.addEventListener('change', (e) => window.updateLayoutWidth('navigator', e.target.value, true));
    $('#json-width-slider')?.addEventListener('input', (e) => window.updateLayoutWidth('json', e.target.value, false));
    $('#json-width-slider')?.addEventListener('change', (e) => window.updateLayoutWidth('json', e.target.value, true));
    $('#reset-layout-btn')?.addEventListener('click', () => {
      state.navigatorWidth = state.layoutDefaults.navigatorWidth;
      state.jsonPanelWidth = state.layoutDefaults.jsonPanelWidth;
      applyAndPersistLayout();
      renderView('settings');
    });
    $('#save-ui-settings-btn')?.addEventListener('click', () => {
      const address = $('#settings-tb-url').value.trim();
      if (address && (!URL.canParse(address) || !['http:', 'https:'].includes(new URL(address).protocol))) return showToast('请输入有效的 HTTP 或 HTTPS 地址');
      localStorage.setItem('sd-rescripts:tensorboard-url', address);
      localStorage.setItem('sd-rescripts:tb-auto', String($('#tb-auto').checked));
      for (const key of ['optimizers','schedulers']) {
        const selected = [...container.querySelectorAll(`#settings-${key} input:checked`)].map(i=>i.value);
        localStorage.setItem('sd-rescripts:visible-'+key, JSON.stringify(selected));
      }
      showToast('训练 UI 设置已保存。');
    });
  };
}
