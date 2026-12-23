import { offerLocalPreview } from '../features/localDatasetPreview.js';
// actions/sampleActions.js — 训练预览/数据集预览 actions
//   openSampleLightbox / lightboxNav / closeSampleLightbox
//   openOutputFolder
//   scanDataset / toggleFolderPreview / loadMoreThumbs
//   runTrainingPreflight
//
// 依赖（工厂注入）：state, api, showToast, renderView,
//   getSortedSamples（来自 samples renderer）, buildRunConfig

export function createSampleActions({ state, api, showToast, renderView, getSortedSamples, buildRunConfig }) {
  let _lightboxIndex = -1;

  function openSampleLightbox(fileName) {
    var lightbox = document.getElementById('sample-lightbox');
    var img = document.getElementById('sample-lightbox-img');
    var nameEl = document.getElementById('sample-lightbox-name');
    if (!lightbox || !img) return;
    // 找到当前图片在排序后列表中的索引
    var sorted = getSortedSamples();
    _lightboxIndex = sorted.findIndex(function(s) { return s.name === fileName; });
    img.src = '/api/local/sample_file?name=' + encodeURIComponent(fileName);
    if (nameEl) nameEl.textContent = fileName;
    lightbox.classList.add('open');
  }

  function lightboxNav(dir) {
    var sorted = getSortedSamples();
    if (sorted.length === 0) return;
    _lightboxIndex = (_lightboxIndex + dir + sorted.length) % sorted.length;
    var target = sorted[_lightboxIndex];
    var img = document.getElementById('sample-lightbox-img');
    var nameEl = document.getElementById('sample-lightbox-name');
    if (img) img.src = '/api/local/sample_file?name=' + encodeURIComponent(target.name);
    if (nameEl) nameEl.textContent = target.name;
  }

  function closeSampleLightbox(event) {
    // 点击箭头、图片、文件名时不关闭
    if (event && event.target) {
      var tag = event.target.tagName;
      if (tag === 'IMG' || event.target.classList.contains('lb-arrow') || event.target.closest('.sample-lightbox-inner')) return;
    }
    var lightbox = document.getElementById('sample-lightbox');
    if (lightbox) lightbox.classList.remove('open');
    _lightboxIndex = -1;
  }

  // 键盘左右翻页 + ESC 关闭（一次性安装）
  function bindKeyboardShortcuts() {
    document.addEventListener('keydown', function(e) {
      var lightbox = document.getElementById('sample-lightbox');
      if (!lightbox || !lightbox.classList.contains('open')) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); lightboxNav(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); lightboxNav(1); }
      else if (e.key === 'Escape') { closeSampleLightbox(); }
    });
  }
  bindKeyboardShortcuts();

  async function openOutputFolder() {
    try {
      await api.openFolder('output');
      showToast('✓ 已打开 output 文件夹');
    } catch (e) {
      showToast(e.message || '打开文件夹失败');
    }
  }

  async function scanDataset() {
    var dataDir = state.config.train_data_dir;
    if (!dataDir) { showToast('请先设置 train_data_dir'); return; }
    state.loading.preflight = true;
    if (state.activeModule === 'training') renderView('training');
    try {
      var resp = await api.analyzeDataset({ path: dataDir, caption_extension: state.config.caption_extension || '.txt' });
      if (resp.status === 'success' && resp.data) {
        state.datasetAnalysis = resp.data;
      } else {
        showToast(resp.message || '数据集扫描失败');
      }
    } catch(e) {
      showToast(e.message || '数据集扫描失败');
    } finally {
      state.loading.preflight = false;
      if (state.activeModule === 'training') renderView('training');
    }
  }

  function toggleFolderPreview(idx, rowEl) {
    const panel = document.getElementById('pf-thumbs-' + idx);
    if (!panel) return;
    const show = panel.style.display === 'none';
    panel.style.display = show ? 'flex' : 'none';
    rowEl?.setAttribute('aria-expanded', String(show));
    if (show && !panel.dataset.loaded) return loadMoreThumbs(idx, 6);
  }

  function openDatasetImage(path, file) {
    const dialog = document.createElement('dialog');
    dialog.className = 'pf-image-dialog';
    const img = document.createElement('img');
    img.alt = path.split(/[\\/]/).pop();
    img.src = file ? URL.createObjectURL(file) : '/api/image_resize/file?max_size=1536&path=' + encodeURIComponent(path);
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '关闭 · Esc';
    close.className = 'btn btn-outline btn-sm';
    dialog.append(img, close);
    dialog.onclick = () => dialog.close();
    dialog.onclose = () => { if (file) URL.revokeObjectURL(img.src); dialog.remove(); };
    document.body.append(dialog);
    dialog.showModal();
  }

  async function loadMoreThumbs(idx, limit) {
    const panel = document.getElementById('pf-thumbs-' + idx);
    if (!panel || panel.dataset.busy) return;
    const folder = panel.dataset.folder;
    if (!folder) { panel.textContent = '未找到目录，请重新预检。'; return; }
    panel.dataset.busy = '1';
    const more = panel.querySelector('.pf-more') || document.createElement('button');
    more.type = 'button';
    more.className = 'btn btn-outline btn-sm pf-more';
    more.textContent = '加载中…';
    more.disabled = true;
    panel.append(more);
    try {
      const response = await api.listDatasetImages(folder,limit);
      if (!panel.isConnected) return;
      const {images,total,first_tag} = response?.data || {};
      if (!Array.isArray(images)) throw Error(response?.message || '读取目录失败');
      const tag = document.getElementById('pf-tag-' + idx);
      if (tag && first_tag) tag.textContent = first_tag;
      const previous = new Map([...panel.querySelectorAll('[data-image]')].map(el=>[el.dataset.image,el]));
      const tiles = images.map(path => {
        if (previous.has(path)) return previous.get(path);
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'train-pf-thumb';
        tile.title = tile.dataset.image = path;
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.alt = path.split(/[\\/]/).pop();
        img.src = '/api/image_resize/file?max_size=240&path=' + encodeURIComponent(path);
        img.onerror = () => {
          if (tile.isConnected) offerLocalPreview(panel, openDatasetImage);
          tile.textContent = '重试';
          tile.onclick = () => { tile.replaceChildren(img); img.src = img.src; };
        };
        img.onload = () => { tile.onclick = () => openDatasetImage(path); };
        tile.append(img);
        return tile;
      });
      const local = panel.querySelector('.pf-local');
      panel.replaceChildren(...(local ? [local] : []), ...tiles);
      if (!images.length) panel.textContent = '目录中没有可预览的图片。';
      if (total > images.length) {
        more.textContent = `加载更多 · ${images.length}/${total}`;
        more.onclick = () => loadMoreThumbs(idx, Math.min(total,images.length+24));
        panel.append(more);
      }
      panel.dataset.loaded = 'true';
    } catch (error) {
      offerLocalPreview(panel, openDatasetImage);
      more.textContent = `重试 · ${error.message}`;
      more.onclick = () => loadMoreThumbs(idx, limit);
    } finally {
      more.disabled = false;
      delete panel.dataset.busy;
    }
  }

  async function runTrainingPreflight() {
    state.loading.preflight = true;
 if (state.activeModule === 'training') renderView('training');
    try {
      const config = buildRunConfig(state.config, state.activeTrainingType);
      var response = await api.runPreflight(config);
      state.preflight = response.status === 'success' ? {...response.data, previewRoot: config.train_data_dir} : { can_start: false, errors: [response.message || 'Failed'], warnings: [], notes: [] };
    } catch(e){
      state.preflight = { can_start: false, errors: [e.message || 'Failed'], warnings: [], notes: [] };
    } finally {
   state.loading.preflight = false;
      if (state.activeModule === 'training') renderView('training');
      else if (state.activeModule === 'config') renderView('config');
    }
  }

  return {
    openSampleLightbox,
    lightboxNav,
    closeSampleLightbox,
    openOutputFolder,
    scanDataset,
    toggleFolderPreview,
    loadMoreThumbs,
    runTrainingPreflight,
  };
}
