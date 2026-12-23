// §2.1: choose a tagger, review generated captions, then commit. No persisted credentials.
import { postJson } from '../../apiTransport.js';

async function editor(action, body) {
  const result = await postJson(`/api/tageditor/${action}`,body);
  if (result?.status === 'error' || result?.success === false || !result?.data) throw Error(result?.message || '标签接口不可用');
  return result.data;
}

export function mountHybrid(content, prompts) {
  const panels = [...content.querySelectorAll(':scope > section')];
  const hybrid = panels[2];
  const el = name => hybrid.querySelector('#hybrid-'+name);
  const nav = document.createElement('nav');
  nav.className = 'tagger-modes ws-actions';
  content.prepend(nav);
  const buttons = ['WD14 / CL','LLM','混合打标'].map((label,i)=>{
    const button = document.createElement('button');
    button.textContent = label;
    button.type = 'button';
    button.onclick = () => select(i);
    nav.append(button);
    return button;
  });
  function select(index) {
    panels.forEach((panel,i)=>{
      panel.hidden = index !== i;
      buttons[i].setAttribute('aria-pressed',String(index === i));
    });
    sessionStorage.setItem('lx-tagger-mode',index);
  }
  select(Number(sessionStorage.getItem('lx-tagger-mode')) || 0);
  const key = 'lx-hybrid-settings-v1';
  const fields = ['wd-model','trigger-word','separator','model','threshold','retries','exclude','recursive','underscore','escape','output-format'];
  let settings = {};
  try { settings = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  for (const name of fields) {
    const input = el(name);
    const attr = input.type === 'checkbox' ? 'checked' : 'value';
    if (settings[name] != null && (input.tagName !== 'SELECT' || [...input.options].some(o=>o.value===settings[name]))) input[attr] = settings[name];
    input.onchange = () => {
      settings[name] = input[attr];
      localStorage.setItem(key,JSON.stringify(settings));
    };
  }
  const note = el('report');
  const preview = el('results');
  const action = hybrid.querySelector('#btn-run-hybrid-tagger');
  const commit = el('commit');
  let pending, stopped = false;
  function sync() {
    const channel = el('source').value === 'channel';
    for (const name of ['channel','fallback-channels','fallback-enabled','temperature','max-tokens']) el(name).closest('.config-group').hidden = !channel;
    el('api-key').closest('.config-group').hidden = el('source').value !== 'gemini';
    for (const name of ['model','retries']) el(name).closest('.config-group').hidden = el('source').value === 'existing';
    action.textContent = channel ? '提交混合任务' : '生成预览';
    el('commit').hidden = true;
    preview.textContent = '';
    note.textContent = '';
    pending = null;
  }
  hybrid.addEventListener('input',sync);
  sync();
  function busy(value) {
    for (const node of hybrid.querySelectorAll('input,select,button,textarea')) {
      if (value) { node.dataset.wasDisabled = String(node.disabled); node.disabled = true; }
      else node.disabled = node.dataset.wasDisabled === 'true';
    }
    el('stop').hidden = !value;
    el('stop').disabled = false;
  }
  el('stop').onclick = () => { stopped = true; };
  async function generate(check = false) {
    const dir = el('tagger-path').value.trim();
    if (!dir) { note.textContent = '请先选择数据集文件夹。'; return; }
    const json = el('output-format').value === 'json';
    const separator = el('separator').value;
    const trigger = el('trigger-word').value.trim();
    const cloud = !check && el('source').value === 'gemini';
    if (cloud && !el('api-key').value.trim()) { note.textContent = '请填写本次使用的 Gemini Key。'; return; }
    if (cloud && !confirm('将数据集内待处理的图片及提示词通过训练器发送给 Gemini，可能产生费用。继续？')) return;
    const query = {dir,recursive:el('recursive').checked,caption_extension:json?'.json':'.txt'};
    const updates = [], lines = [];
    const conflict = el('conflict').value;
    let offset = 0, issues = 0;
    sync(); busy(true); stopped = false;
    try {
      do {
        note.textContent = `读取数据集… ${offset}`;
        const page = await editor('dataset',{...query,offset,limit:100});
        if (!page.items?.length) break;
        for (const item of page.items) {
          if (stopped || !content.contains(hybrid)) return;
          offset++;
          note.textContent = `正在处理 ${offset} / ${page.total}`;
          const original = item.caption || '';
          const missing = trigger && !original.startsWith(trigger+',') && original !== trigger && !item.caption_components?.triggers?.includes(trigger);
          const unsafe = !item.caption_revision || !item.caption_path?.toLowerCase().endsWith(query.caption_extension) || (item.source_caption_path && item.source_caption_path !== item.caption_path);
          const push = caption => {
            updates.push({image_path:item.image_path,caption,expected_revision:item.caption_revision});
            lines.push(`${item.relative_path || item.image_path}\n${caption}`);
          };
          if (check) {
            const invalid = json ? !item.caption_components?.nl : separator && !original.includes(separator);
            if (!original || invalid || missing) {
              issues++;
              if (!unsafe && !json && original && missing && !invalid) push(`${trigger}, ${original}`);
              else lines.push(`${item.relative_path} · ${!original?'无描述':invalid?'缺少分隔符或自然语言':'缺少触发词'}`);
            }
            continue;
          }
          if (unsafe || (item.caption_exists && (conflict === 'ignore' || json))) { lines.push(`${item.relative_path} · 跳过已有或受保护的文件`); continue; }
          let nl = item.caption_components?.nl || original;
          if (!cloud && !nl.trim()) { lines.push(`${item.relative_path} · 无已有描述`); continue; }
          const infer = (method,config)=>editor('interrogate',{image_path:item.image_path,method,config});
          const wd = await infer('wd14',{model:el('wd-model').value,threshold:Number(el('threshold').value),replace_underscore:el('underscore').checked,exclude_tags:el('exclude').value.split(',').map(s=>s.trim()).filter(Boolean)});
          const tags = (wd.tags || []).map(t=>el('escape').checked?t.replace(/[()]/g,'\\$&'):t);
          if (!tags.length) {lines.push(`${item.relative_path} · 无有效标签`); continue;}
          if (cloud) {
            const filename = item.image_path.split(/[\\/]/).pop();
            const vars = {wd_tags:tags.join(', '),existing_caption:original,filename,image_name:filename,stem:filename.replace(/\.[^.]+$/,'')};
            const prompt = [prompts.hybrid?.system_prompt,prompts.hybrid?.user_template || 'Describe this image in natural language using {wd_tags}. Return only the description.'].filter(Boolean).join('\n').replace(/\{(\w+)\}/g,(s,k)=>vars[k]??s);
            for (let retry = 0; ; retry++) {
              if (stopped || !content.contains(hybrid)) return;
              try {
                nl = (await infer('gemini',{model:el('model').value.trim() || 'gemini-2.5-flash',api_key:el('api-key').value.trim(),prompt})).caption?.trim();
                if (!nl) throw Error('Gemini 没有返回描述');
                break;
              } catch { if (retry >= Math.min(5,Number(el('retries').value)||0)) throw Error('Gemini 请求失败，请检查模型和凭据。'); }
            }
          }
          const text = [trigger,...tags].filter(Boolean).join(', ')+separator+nl;
          if (json) push(JSON.stringify({trigger,tags,nl}));
          else if (cloud && original && ['append','prepend'].includes(conflict)) push((conflict==='append'?[original,text]:[text,original]).join(', '));
          else push(text);
        }
        if (offset >= page.total) break;
      } while (!stopped);
      if (stopped) return;
      preview.textContent = lines.join('\n\n') || '未发现问题或没有可处理的图片。';
      note.textContent = `共 ${offset} 张 · ${check?`问题 ${issues} 项 · `:''}待写入 ${updates.length} 条，尚未修改文件。`;
      pending = {...query,updates,create_backup:true,backup_label:'hybrid'};
      commit.hidden = !updates.length;
      commit.textContent = check ? '备份并补齐触发词' : '备份并写入';
    } catch (e) { note.textContent = e.message; }
    finally { busy(false); if (stopped) note.textContent = '已停止，未写入。'; }
  }
  el('check').onclick = () => generate(true);
  commit.onclick = async () => {
    if (!pending || !confirm(`确认备份并写入 ${pending.updates.length} 个文件？\n${pending.dir}`)) return;
    busy(true); el('stop').hidden = true;
    try {
      const result = await editor('save_batch',pending);
      note.textContent = `成功 ${result.success} · 失败 ${result.failed} ${(result.errors || []).join('；')}`;
      commit.hidden = true;
    } catch (e) { note.textContent = e.message; }
    finally { busy(false); }
  };
  return generate;
}
