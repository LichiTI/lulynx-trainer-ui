import { organizeSections } from './sectionPresentation.js';
import { resolveTabLabel } from '../schemaFieldI18n.js';

export function createConfigShellRenderer({
  state,
  UI_TABS,
  getAvailableTabs,
  getSectionsForTab,
  isFieldVisible,
  renderSection,
  escapeHtml,
}) {
  function getVisibleSections(trainingType, waterfall) {
    const expert = !!state.config.performance_expert_mode;
    const input = [];
    for (const tab of getAvailableTabs(trainingType, state.config)) {
      for (const section of getSectionsForTab(tab.key, trainingType)) {
        if (section.expert && !expert) continue;
        const fields = section.fields.filter(f => f.type !== 'hidden' && isFieldVisible(f, state.config));
        input.push({...section,fields,tab:tab.key,_tabKey:tab.key,_tabLabel:resolveTabLabel(tab,state.lang)});
      }
    }
    const sections = organizeSections(input, expert);
    return waterfall ? sections : sections.filter(s=>s.tab===state.activeTab);
  }

  function renderSections(trainingType, waterfall, visibleSections = getVisibleSections(trainingType, waterfall)) {
    let lastRenderedTab = '';
    return visibleSections.map((section) => {
      if (!waterfall) return renderSection(section);
      let prefix = '';
      if (section._tabKey && section._tabKey !== lastRenderedTab) {
        lastRenderedTab = section._tabKey;
        prefix = `<div class="waterfall-tab-anchor" id="waterfall-tab-${escapeHtml(section._tabKey)}" data-waterfall-tab="${escapeHtml(section._tabKey)}">
          <h2 class="waterfall-tab-title">${escapeHtml(section._tabLabel)}</h2>
        </div>`;
      }
      return prefix + renderSection(section);
    }).join('');
  }

  return {
    renderSections,
    getVisibleSections,
  };
}
