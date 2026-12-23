// Presentation only: never mutate the schema shared by defaults, drafts and run payloads.
const main = {model:'model-settings', dataset:'dataset-settings', training:'training-settings', network:'network-settings', optimizer:'optimizer-settings', preview:'preview-settings', speed:'speed-settings'};
const folded = new Set(['data-aug-settings','noise-settings','validation-settings']);
const advanced = new Set(['subset-timestep-offsets','edit-source-latents','caption-extra','timestep-sampling-settings']);
const controls = fields => fields.filter(f => f.type !== 'ui_group');

export function organizeSections(input, expert) {
  const sections = [], seen = new Set();
  for (const source of input) {
    const id = source.id.replace(/^registry-/, '');
    const fields = source.fields.filter(field => {
      if (field.type === 'ui_group') return true;
      if (seen.has(field.key)) return false;
      seen.add(field.key);
      return true;
    });
    if (!controls(fields).length) continue;
    const existing = sections.find(s => s.id === id || (s.tab === source.tab && s.title && s.title === source.title));
    if (existing) existing.fields.push(...fields);
    else sections.push({...source, id, fields, closed:folded.has(id) || (!expert && advanced.has(id))});
  }
  const caption = sections.find(s => s.id === 'caption-settings');
  const start = caption?.fields.findIndex(f => f.key === 'caption_replacements');
  if (start > 0) {
    const fields = caption.fields.splice(start);
    sections.splice(sections.indexOf(caption)+1,0,{...caption,fields,id:'caption-extra',title:'Caption 替换与高级选项',title_en:'Caption replacements and advanced options',description:'',closed:!expert});
  }
  for (const tab of new Set(sections.map(s=>s.tab))) {
    const group = sections.filter(s => s.tab === tab);
    const target = group.find(s=>s.id===main[tab]) || group.find(s=>!s.closed && controls(s.fields).length>1) || group[0];
    for (const section of group) {
      if (section === target || section.closed || advanced.has(section.id) || section.id === 'weight-composer') continue;
      if (controls(section.fields).length !== 1 && section.id !== 'training-intent-profile') continue;
      if (section.id === 'training-intent-profile') {
        target.fields.unshift(...section.fields);
        target.hasIntent = true;
      } else target.fields.push(...section.fields);
      sections.splice(sections.indexOf(section),1);
    }
  }
  // Keep Anima's advanced sampler next to its basic sampling controls in both views.
  const anima = sections.find(s => s.id === 'anima-params');
  const sampler = sections.find(s => s.id === 'timestep-sampling-settings');
  if (anima && sampler) {
    sections.splice(sections.indexOf(sampler), 1);
    Object.assign(sampler, {tab: anima.tab, _tabKey: anima._tabKey, _tabLabel: anima._tabLabel});
    sections.splice(sections.indexOf(anima) + 1, 0, sampler);
  }
  return sections;
}
