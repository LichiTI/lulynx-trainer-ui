// actions/config.js — 配置读写 actions
//   isTruthyConfigFlag / enforceLycorisDoraSafety / mergeConfigPatch /
//   syncConfigState / refreshFieldHighlights / getPresetLabel /
//   updateConfigValue / resetFieldValue / undoFieldValue /
//   resetAllParams / applyPreset
import { OPTIMIZER_ARG_TEMPLATES } from '../features/optimizerParams.js';
//
// 依赖（工厂注入）：state, getFieldDefinition, normalizeDraftValue,
//   createDefaultConfig, CONDITIONAL_KEYS,DRAFT_STORAGE_KEY,
//   saveDraft, updateJSONPreview, renderView, resetTransientState

export function createConfigActions({
  state,
  getFieldDefinition,
  normalizeDraftValue,
  createDefaultConfig,
CONDITIONAL_KEYS,
  DRAFT_STORAGE_KEY,
  saveDraft,
updateJSONPreview,
  renderView,
  resetTransientState,
}) {
  function isTruthyConfigFlag(value) {
  if (value === true || value === 1) {
      return true;
   }
    return String(value ?? '').trim().toLowerCase() === 'true';
  }

  function enforceLycorisDoraSafety(target = state.config) {
    if (!target || typeof target !== 'object') {
      return false;
    }
    const networkModule = String(target.network_module|| '').trim().toLowerCase();
    if (networkModule !== 'lycoris.kohya' || !isTruthyConfigFlag(target.dora_wd)) {
      return false;
    }
    if (target.bypass_mode !== false) {
      target.bypass_mode = false;
      return true;
    }
    return false;
  }

  function mergeConfigPatch(patch) {
    if (!patch || typeof patch !== 'object') {
      return;
    }

    const incomingType = patch.__training_type__ || patch.model_train_type || state.activeTrainingType || '';
    if (incomingType.startsWith('sdxl-') && patch.resolution === '512,512') {
      patch = { ...patch, resolution: '1024,1024' };
    }

    for (const [key, value] of Object.entries(patch)) {
      const field = getFieldDefinition(key, state.activeTrainingType);
      if (!field) {
        continue;
      }
      state.config[key] = normalizeDraftValue(field, value);
    }
    enforceLycorisDoraSafety();
  }

  function refreshFieldHighlights() {
    document.querySelectorAll('.config-group[data-field-key]').forEach((el) => {
      const key = el.dataset.fieldKey;
      const field = getFieldDefinition(key, state.activeTrainingType);
      if (!field) return;
      const value = state.config[key];
      const defaultValue = field.defaultValue ?? '';
      const isModified = String(value ?? '') !== String(defaultValue);
      el.classList.toggle('field-modified', isModified);
    });
  }

  function syncConfigState() {
    enforceLycorisDoraSafety();
    saveDraft();
    updateJSONPreview();
  refreshFieldHighlights();
  }

  function getPresetLabel(preset, index) {
    if (preset?.name) {
      return preset.name;
    }
    if (preset?.output_name) {
      return preset.output_name;
    }
    return `预设 ${index + 1}`;
  }

  function explicitFieldSet() {
    const typeId = state.activeTrainingType || 'sdxl-lora';
    state.trainingIntentExplicitFields ||= {};
    state.trainingIntentExplicitFields[typeId] ||= new Set();
    return state.trainingIntentExplicitFields[typeId];
  }

  function markExplicitField(key) {
    if (key) explicitFieldSet().add(key);
  }

  // A numerical input must survive intermediate values (empty, minus, decimals).
  // Commit the draft immediately but defer dependent layout changes until blur.
  const pendingInputs = new WeakSet();
  function refreshDependentFields(key) {
    const selector = `[data-field-key="${CSS.escape(key)}"]`;
    const anchor = document.querySelector(selector);
    const scroll = anchor?.closest('.content-area');
    const top = anchor?.getBoundingClientRect().top;
    const focused = document.activeElement;
    const focusKey = focused?.closest('[data-field-key]')?.dataset.fieldKey;
    const scrollTop = scroll?.scrollTop;
    renderView('config');
    if (scroll) {
      const replacement = document.querySelector(selector);
      scroll.scrollTop = replacement ? scroll.scrollTop + replacement.getBoundingClientRect().top - top : scrollTop;
    }
    if (focusKey && !focused.isConnected && focused.matches('input,select,textarea')) {
      const next = document.querySelector(`[data-field-key="${CSS.escape(focusKey)}"] ${focused.localName}`);
      next?.focus({preventScroll:true});
    }
  }

  async function updateConfigValue(key, rawValue, options = {}) {
    if (options.explicit !== false) markExplicitField(key);
    const field = getFieldDefinition(key, state.activeTrainingType);
    const normalizedValue = normalizeDraftValue(field, rawValue);
    const previousValue = state.config[key];
    if (String(previousValue ?? '') !== String(normalizedValue ?? '')) {
      state.fieldUndo[key] = previousValue;
    }
    state.config[key] = normalizedValue;
    enforceLycorisDoraSafety();

    if (key === 'optimizer_type') {
      const prevKey = String(previousValue ?? '').trim().toLowerCase();
      const nextKey = String(normalizedValue ?? '').trim().toLowerCase();
      if (prevKey !== nextKey) {
        const prevTemplate = OPTIMIZER_ARG_TEMPLATES[prevKey] || '';
        const nextTemplate = OPTIMIZER_ARG_TEMPLATES[nextKey] || '';
        const current = String(state.config.optimizer_args_custom ?? '').trim();
        if (!current || current === prevTemplate) {
          state.config.optimizer_args_custom = nextTemplate;
        }
      }
    }

    // Model architecture detection for model path fields
    if (key === 'pretrained_model_name_or_path' && normalizedValue) {
      // Import validation function dynamically
      if (window.validateModelSelection) {
        await window.validateModelSelection(normalizedValue, key);
      }
    }

    if (CONDITIONAL_KEYS.has(key) && state.activeModule === 'config') {
      const active = document.activeElement;
      if (active?.matches('input[type=number]') && active.closest('[data-field-key]')?.dataset.fieldKey === key) {
        syncConfigState();
        if (!pendingInputs.has(active)) {
          pendingInputs.add(active);
          active.addEventListener('blur', () => {
            pendingInputs.delete(active);
            setTimeout(() => {
              if (active.isConnected && state.activeModule === 'config' && document.activeElement !== active) refreshDependentFields(key);
            }, 0);
          }, {once:true});
        }
        return;
      }
      saveDraft();
      refreshDependentFields(key);
      return;
    }
    syncConfigState();
  }

  function resetAllParams() {
    state.config = createDefaultConfig(state.activeTrainingType);
    state.trainingIntentExplicitFields[state.activeTrainingType] = new Set();
    state.hasLocalDraft = false;
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    resetTransientState();
    if (state.activeModule === 'config') {
      renderView('config');
    } else {
      updateJSONPreview();
    }
  }

  function resetFieldValue(key) {
    const field = getFieldDefinition(key, state.activeTrainingType);
    if (!field) return;
    state.activeFieldMenu = null;
    updateConfigValue(key, field.defaultValue ?? '');
    if (state.activeModule === 'config') renderView('config');
  }

  function undoFieldValue(key) {
    if (!Object.hasOwn(state.fieldUndo, key)) {
      return;
    }
    const previousValue = state.fieldUndo[key];
    delete state.fieldUndo[key];
    state.activeFieldMenu = null;
    const field = getFieldDefinition(key, state.activeTrainingType);
    state.config[key] = normalizeDraftValue(field, previousValue);
    syncConfigState();
    if (state.activeModule === 'config') renderView('config');
  }

  function applyModelPaths(paths) {
    const entries = Object.entries(paths).filter(([key, path]) =>
      typeof path === 'string' && path.trim() && getFieldDefinition(key, state.activeTrainingType));
    if (!entries.length) return 0;
    for (const [key, path] of entries) {
      if (state.config[key] !== path) state.fieldUndo[key] = state.config[key];
      markExplicitField(key);
    }
    mergeConfigPatch(Object.fromEntries(entries));
    state.hasLocalDraft = true;
    resetTransientState();
    saveDraft();
    if (state.activeModule === 'config') renderView('config');
    else updateJSONPreview();
    return entries.filter(([key, path]) => state.config[key] === path).length;
  }

  function _doApplyPreset(index) {
    const preset = state.presets[index];
    if (!preset) return;
    mergeConfigPatch(preset);
    for (const key of Object.keys(preset)) {
      if (getFieldDefinition(key, state.activeTrainingType)) markExplicitField(key);
    }
    state.hasLocalDraft = true;
    resetTransientState();
    saveDraft();
    renderView('config');
  }

  function applyPreset(index) {
    const preset = state.presets[index];
    if (!preset) return;
    // Feature 8：若 presetDiffTool 已加载，先弹 diff 确认弹窗
    if (window.openPresetDiff) {
      window.openPresetDiff(index);
      return;
    }
    _doApplyPreset(index);
  }

  return {
    isTruthyConfigFlag,
    enforceLycorisDoraSafety,
    mergeConfigPatch,
    applyModelPaths,
    refreshFieldHighlights,
    syncConfigState,
    getPresetLabel,
    updateConfigValue,
    resetAllParams,
    resetFieldValue,
    undoFieldValue,
    applyPreset,
  };
}
