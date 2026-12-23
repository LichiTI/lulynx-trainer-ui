// §2.1 / §3.6: model first, versions second, status third. One primary action:
// apply the chosen version. Use panel/input/text-dim tokens and 8/16/24px spacing.
import {request, postJson} from '../apiTransport.js';
import {buildRunConfig, createDefaultConfig, ALL_TRAINING_TYPES} from '../schemaIndex.js';

const projects = '/api/training_projects';
const drafts = '/api/train_drafts';
const unwrap = response => {
  if (response?.status === 'fail' || response?.success === false || response?.error) throw Error(response.message || response.error || '操作失败');
  return response?.data ?? response;
};
export function openWorkspace({state, mergeConfigPatch, saveDraft, renderView}, mode) {
  const id = state.activeTrainingType;
  const dialog = document.createElement('dialog');
  dialog.className = 'trainer-workspace';
  dialog.setAttribute('aria-labelledby','workspace-heading');
  dialog.innerHTML = `<header><h2 id="workspace-heading">${mode === 'preview' ? '后端配置预览' : '训练项目与草稿'}</h2><button type="button" data-op="close">关闭</button></header>
    <p class="ws-context"></p><p role="status"></p>
    ${mode === 'preview' ? '<pre></pre>' : `<fieldset><legend>当前模型的服务端草稿</legend><div class="ws-actions"><button data-op="save">保存草稿</button><button data-op="restore">恢复草稿</button><button data-op="delete">删除草稿</button></div></fieldset>
    <fieldset><legend>项目版本</legend><select aria-label="项目和版本"></select>
    <p class="ws-history"></p><div class="ws-actions"><button data-op="switch">载入版本</button><button data-op="version">覆盖版本</button><button data-op="fork">另存分支</button><button data-op="new">新建项目</button></div></fieldset>`}
    <button data-op="refresh">重新读取</button>`;
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  dialog.showModal();
  const $ = selector => dialog.querySelector(selector);
  $('.ws-context').textContent = id;
  const status = $('[role=status]');
  const select = $('select');
  const button = op => $(`[data-op="${op}"]`);
  let workspace, disk, versions = [], busy = false;
  function sync() {
    if (!select) return;
    const entry = versions[select.selectedIndex];
    $('.ws-history').textContent = entry ? `关联训练 ${entry.version.run_lineage?.length || 0} 次 · ${entry.version.output_namespace || ''}` : '还没有项目，可将当前参数保存为第一个版本。';
    for (const op of ['switch','version','fork']) button(op).disabled = busy || !entry;
    button('new').disabled = busy || !workspace;
    for (const op of ['restore','delete']) button(op).disabled = busy || !disk?.drafts?.[id];
    button('save').disabled = busy || !disk;
  }
  function apply(config) {
    const type = config?.model_train_type || config?.__training_type__ || id;
    if (!ALL_TRAINING_TYPES.some(t=>t.id===type && !t.disabled)) throw Error('当前插件不支持此模型');
    if (type !== id && !window.switchTrainingType(type)) return;
    state.config = createDefaultConfig(type);
    mergeConfigPatch(config);
    state.boundVersion = config.training_project_id ? {project_id:config.training_project_id, version_id:config.training_version_id, revision:workspace?.revision} : null;
    state.fieldUndo = {};
    state.preflight = null;
    saveDraft();
    dialog.close();
    renderView('config');
  }
  async function refresh() {
    if (!select) {
      const config = buildRunConfig(state.config,id);
      const result = unwrap(await postJson('/api/train/config/resolve',{schema_id:id,profile_id:config.profile_id || '',config,include_trainer_config_preview:true}));
      $('pre').textContent = JSON.stringify(result,null,2);
      return '仅解析当前参数，不启动训练。';
    }
    const [a,b] = await Promise.allSettled([request(drafts).then(unwrap),request(projects).then(unwrap)]);
    disk = a.value;
    workspace = b.value;
    versions = (workspace?.projects || []).flatMap(project=>project.versions.map(version=>({project,version})));
    select.replaceChildren(...versions.map(({project,version})=>new Option(`${project.name} / ${version.name}`,version.id)));
    if (workspace?.active_version_id) select.value = workspace.active_version_id;
    return [disk ? (disk.drafts?.[id] ? `已有草稿 · 修订 ${disk.revision}` : '此模型暂无草稿') : `草稿不可用：${a.reason?.message}`, workspace ? `项目 ${workspace.projects.length} 个` : `项目不可用：${b.reason?.message}`].join('　');
  }
  async function operate(op) {
    if (op === 'refresh') return refresh();
    const config = {...state.config,model_train_type:id};
    if (op === 'restore') {
      if (confirm('用服务端草稿替换当前表单？')) apply(disk.drafts[id]);
      return;
    }
    if (op === 'delete') {
      if (!confirm('删除该模型的服务端草稿？本地表单不变。')) return;
      unwrap(await request(`${drafts}?type_id=${encodeURIComponent(id)}&revision=${disk.revision}`,{method:'DELETE'}));
    } else if (op === 'save') {
      if (disk.drafts[id] && !confirm('覆盖服务端已有草稿？')) return;
      unwrap(await postJson(drafts,{revision:disk.revision,typeId:id,drafts:{[id]:config}}));
    } else {
      const item = versions[select.selectedIndex];
      const body = {revision:workspace.revision,project_id:item?.project.id,version_id:item?.version.id};
      if (op === 'switch') {
        if (!confirm('载入所选版本并替换当前表单？')) return;
        const updated = unwrap(await postJson(`${projects}/switch`,body));
        if (!updated.active_config) throw Error('所选版本没有配置');
        workspace = updated;
        return apply(updated.active_config);
      }
      if (op === 'version') {
        if (!confirm('用当前配置覆盖版本？项目共用的数据集引用也可能更新。')) return;
        unwrap(await request(`${projects}/version`,{method:'PUT',body:JSON.stringify({...body,config})}));
      } else {
        const name = prompt(op === 'fork' ? '以当前参数创建分支，输入名称' : '输入项目名称')?.trim();
        if (!name) return;
        unwrap(await postJson(op === 'fork' ? `${projects}/fork` : projects,{...body,name,config}));
      }
    }
    return `已完成 · ${await refresh()}`;
  }
  async function run(op) {
    if (busy) return;
    busy = true;
    status.textContent = '正在与训练器同步…';
    sync();
    try { status.textContent = await operate(op) || '未更改'; }
    catch (error) { status.textContent = `请求未完成：${error.message}。请检查后端版本或重新读取。`; }
    finally { busy = false; sync(); }
  }
  select?.addEventListener('change',sync);
  dialog.onclick = event => {
    const op = event.target.dataset.op;
    if (op === 'close') dialog.close();
    else if (op) run(op);
  };
  run('refresh');
}
