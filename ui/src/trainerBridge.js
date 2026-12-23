import * as classic from './generated/classic.js';
import { bN as evolutionTypes, bQ as evolutionSections } from './generated/evolution.js';
import registry from './generated/registry.json' with { type: 'json' };

const registryById = new Map(registry.map(model => [model.id, model]));
const evolutionIds = new Set(evolutionTypes.map(t => t.id));
export function mergeTypes(types) {
  for (const { id, group, label, hidden, disabled, disabledReason } of [...classic.types, ...evolutionTypes, ...registry]) {
    const current = types.find(t => t.id === id);
    if (!current) types.push({ id, group, label, hidden, disabled, disabledReason });
    else if (!hidden && !disabled && evolutionIds.has(id)) current.hidden = false;
  }
}

function registryField(field) {
  const conditions = field.conditions || [];
  const visibleWhen = config => conditions.every(({ field, op, value }) => {
    const actual = config[field];
    switch (op) {
      case 'eq': return actual === value;
      case 'neq': return actual !== value;
      case 'in': return value.includes(actual);
      case 'gt': return actual > value;
      case 'lt': return actual < value;
      default: return false;
    }
  });
  visibleWhen.deps = new Set(conditions.map(c => c.field));
  return { ...field, visibleWhen, pickerType:field.type };
}

const optionValue = option => String(option?.value ?? option);
export function mergeSections(map, types) {
  for (const {id} of types) {
    const existing = map[id] || [];
    const output = existing.map(s => ({ ...s, fields:s.fields.map(f => ({...f})) }));
    const seen = new Map(output.flatMap(s => s.fields.map(f => [f.key, f])));
    function append(sections, source) {
      for (const section of sections) {
        const fields = [];
        for (const field of section.fields) {
          const previous = seen.get(field.key);
          if (previous) {
            if (field.key !== 'optimizer_type' && previous.type === 'select' && field.type === 'select' && Array.isArray(previous.options) && Array.isArray(field.options)) {
              const values = new Set((previous.options || []).map(optionValue));
              previous.options = [...(previous.options || []), ...field.options.filter(o => !values.has(optionValue(o)))];
            }
            continue;
          }
          if (field.key === 'pretrained_model' && seen.has('pretrained_model_name_or_path')) continue;
          const next = source === 'registry' ? registryField(field) : {...field};
          if (next.type === 'concept_direction_pairs') next.type = 'textarea';
          if (existing.length || source === 'registry') next.supplemental = true;
          seen.set(next.key, next);
          fields.push(next);
        }
        if (!fields.length) continue;
        const target = output.find(s => s.id === section.id);
        if (target) target.fields.push(...fields);
        else output.push({...section, fields, tab:({settings:'speed',runtime:'speed',data:'dataset',output:'training',config:'model',contract:'model',dreambooth:'model',lllite:'network',ti:'network',ip:'network',controlnet:'network'})[section.tab] || section.tab});
      }
    }
    if (classic.schemas[id]) append(classic.sections(id), 'classic');
    if (evolutionIds.has(id)) append(evolutionSections(id), 'evolution');
    append(registryById.get(id)?.sections || [], 'registry');
    if (output.length) map[id] = output;
  }
}
