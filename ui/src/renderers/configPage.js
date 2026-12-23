import { applyConditionalGroupTint } from './conditionalGroupTint.js';
import { buildWaterfallMiniNavHTML, clampFloatingPanelIntoViewport } from './waterfallMiniNav.js';

export function createConfigPageRenderer({
  state,
  TRAINING_TYPES,
  openWorkspace,
  escapeHtml,
  renderPreflightOverviewPanel,
  renderPreflightReport,
  renderSlot,
  renderExperimentalTrainingPanel,
  renderConfigSections,
  getVisibleSections,
  renderFloatingTrainingAssistant,
  renderNavigator,
  syncTopbarState,
  syncFooterAction,
  updateJSONPreview,
  setupWaterfallScrollSpy,
  getFieldConditionalParents,
  getFieldDefinition,
}) {
  const disclosure = new Map();
  function renderConfig(container) {
    const trainingType = state.activeTrainingType;
    const typeLabel = TRAINING_TYPES.find((type) => type.id === trainingType)?.label || trainingType;
    const waterfall = !!state.configWaterfall;
    const waterfallTwoColumn = waterfall && !!state.configWaterfallTwoColumn;

    // 瀑布流模式：先取可见分段，供正文渲染与浮动迷你导航共用同一份数据
    const visibleSections = getVisibleSections ? getVisibleSections(trainingType, waterfall) : [];
    const sectionHtml = renderConfigSections(trainingType, waterfall, visibleSections);
    const waterfallMiniNav = waterfall ? buildWaterfallMiniNavHTML({ visibleSections, state, escapeHtml }) : '';

    container.innerHTML = `
      <div class="form-container${waterfall ? ' form-container-waterfall form-container-waterfall-content' : ''}${waterfallTwoColumn ? ' form-container-waterfall-two-column' : ''}">
        <div class="compact-trainer-nav">
          <select aria-label="训练类型" onchange="switchTrainingType(this.value)">${TRAINING_TYPES.filter(t=>!t.hidden && !t.disabled || t.id===trainingType).map(t=>`<option value="${escapeHtml(t.id)}" ${t.id===trainingType?'selected':''}>${escapeHtml(t.group+' / '+t.label)}</option>`).join('')}</select>
          <select aria-label="配置分组" data-tab-choice></select>
        </div>
        <header class="trainer-heading">
          <div><h2>${escapeHtml(typeLabel)} <small>${escapeHtml(TRAINING_TYPES.find(t=>t.id===trainingType)?.group || '')}</small></h2>
          <p>${waterfall ? (waterfallTwoColumn ? '双列瀑布流' : '瀑布流') : '当前页'} · ${visibleSections.length} 个参数组${state.boundVersion ? ' · 已关联项目' : ''}</p></div>
          <div class="ws-actions"><button type="button" data-workspace="projects">项目与草稿</button><button type="button" data-workspace="preview">解析配置</button></div>
        </header>
        ${renderPreflightOverviewPanel()}
        ${renderPreflightReport()}
        ${renderSlot('training.preflight_panel')}
        ${renderSlot('config.after_status_deck')}
        ${renderExperimentalTrainingPanel()}
        ${waterfallMiniNav}
        ${waterfall ? `<div class="waterfall-content${waterfallTwoColumn ? ' waterfall-content-two-column' : ''}">${sectionHtml}</div>` : sectionHtml}
        ${renderFloatingTrainingAssistant()}
      </div>
    `;

    const mode = state.config.performance_expert_mode ? 'expert' : 'standard';
    for (const panel of container.querySelectorAll('details.config-panel')) {
      const key = `${trainingType}:${mode}:${panel.id}`;
      if (disclosure.has(key)) panel.open = disclosure.get(key);
      panel.ontoggle = () => { if (panel.isConnected) disclosure.set(key,panel.open); };
    }
    container.querySelectorAll('[data-workspace]').forEach(button => {
      button.onclick = () => openWorkspace(button.dataset.workspace);
    });
    renderNavigator();
    syncTopbarState();
    const choice = container.querySelector('[data-tab-choice]');
    const tabs = [...document.querySelectorAll('.top-nav-item')].filter(t=>!t.hidden && !t.classList.contains('hidden') && t.style.display !== 'none');
    tabs.forEach((t,i)=>choice.add(new Option(t.textContent.trim(),i,false,t.classList.contains('active'))));
    choice.onchange = () => tabs[choice.selectedIndex]?.click();
    syncFooterAction();
    updateJSONPreview();

    // 父子视觉分组：给"已启用的布尔父开关"展开出来的子项染上与父同档的轮转底色，
    // 相邻父组自动错开，便于分辨哪些子项属于同一个父（见 conditionalGroupTint.js）。
    applyConditionalGroupTint(container, {
      config: state.config || {},
      getFieldConditionalParents,
      getFieldDefinition,
    });

    // 浮动面板可能因折叠/展开或窗口尺寸变化而超出视口，渲染后立即收回可视范围。
    const clampPanels = () => {
      clampFloatingPanelIntoViewport('.floating-training-advisor', (pos) => {
        state.trainingAdvisorPosition = pos;
        localStorage.setItem('sd-rescripts:training-advisor-position', JSON.stringify(pos));
      });
      if (state.configWaterfall) {
        clampFloatingPanelIntoViewport('.waterfall-mini-nav', (pos) => {
          state.waterfallMiniNavPosition = pos;
          localStorage.setItem('sd-rescripts:waterfall-mini-nav-position', JSON.stringify(pos));
        });
      }
    };
    requestAnimationFrame(clampPanels);
    // 窗口 resize 时也重新 clamp，防止面板被挤出可视区域
    if (!state._floatingPanelResizeBound) {
      state._floatingPanelResizeBound = true;
      window.addEventListener('resize', () => requestAnimationFrame(clampPanels));
    }

    if (waterfall) {
      setupWaterfallScrollSpy?.(container);
    }
  }

  return {
    renderConfig,
  };
}
