// Local files are scoped to this panel. No upload, persistent handles, or path changes.
export function offerLocalPreview(panel, openImage) {
  if (panel.querySelector('.pf-local')) return;
  const prompt = document.createElement('div');
  prompt.className = 'pf-local';
  prompt.style.flexBasis = '100%';
  const label = document.createElement('p');
  label.textContent = '部分图片无法读取。外部训练集可选择本地文件夹预览，图片不会上传。';
  const choose = document.createElement('button');
  choose.type = 'button';
  choose.className = 'btn btn-outline btn-sm';
  choose.textContent = '选择本地文件夹预览';
  const input = document.createElement('input');
  input.type = 'file';
  input.webkitdirectory = true;
  input.multiple = true;
  input.hidden = true;
  choose.onclick = () => { input.value = ''; input.click(); };
  prompt.append(label,choose,input);
  panel.prepend(prompt);
  input.onchange = () => {
    const files = Array.from(input.files).filter(file => /\.(png|jpe?g|webp|bmp|gif|avif)$/i.test(file.name) && !file.webkitRelativePath.split('/').some(part=>part.startsWith('.')));
    if (!files.length) { label.textContent = '没有找到可预览的图片，请重新选择。'; return; }
    files.sort((a,b)=>a.webkitRelativePath.localeCompare(b.webkitRelativePath,undefined,{numeric:true}));
    const folder = files[0].webkitRelativePath.split('/')[0];
    panel.dataset.loaded = 'true';
    panel.replaceChildren(prompt);
    const more = document.createElement('button');
    more.className = 'btn btn-outline btn-sm';
    more.type = 'button';
    panel.append(more);
    let count = 0;
    async function append() {
      more.disabled = true;
      const end = Math.min(files.length, count + (count ? 24 : 6));
      while (count < end && more.isConnected) {
        const file = files[count++];
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'train-pf-thumb';
        tile.title = file.webkitRelativePath;
        tile.setAttribute('aria-label',file.name);
        more.before(tile);
        try {
          const bitmap = await createImageBitmap(file);
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 176;
          canvas.style.width = '100%';
          const size = Math.min(bitmap.width, bitmap.height);
          canvas.getContext('2d').drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,176,176);
          bitmap.close();
          tile.append(canvas);
          tile.onclick = () => openImage(file.name, file);
        } catch { tile.disabled = true; tile.textContent = '无法解码'; }
      }
      if (!more.isConnected) return;
      label.textContent = `本地预览 · ${folder} · ${count}/${files.length} 张（不改变训练目录）`;
      more.disabled = false;
      more.textContent = '加载更多';
      if (count === files.length) more.remove();
    }
    more.onclick = append;
    append();
  };
}
