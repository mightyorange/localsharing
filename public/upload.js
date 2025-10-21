
// upload.js - client side chunked/resumable uploader
const fileInput = document.getElementById('file');
const uploadBtn = document.getElementById('uploadBtn');
const status = document.getElementById('status');
const prog = document.getElementById('prog');
const filesList = document.getElementById('files');
const chunkSizeInput = document.getElementById('chunkSize');

uploadBtn.addEventListener('click', async () => {
  const f = fileInput.files[0];
  if (!f) { alert('请选择文件'); return; }
  const chunkSize = Number(chunkSizeInput.value) || 1024*1024;
  await uploadFileChunked(f, { chunkSize, concurrent: 3 });
});

async function uploadFileChunked(file, opts={ chunkSize: 1024*1024, concurrent:3 }) {
  const chunkSize = opts.chunkSize;
  const totalChunks = Math.ceil(file.size / chunkSize);
  // uploadId should be stable for same file -> use name+size+lastModified
  const uploadId = `${file.name}-${file.size}-${file.lastModified}`;
  status.innerText = `准备上传: ${file.name}, ${file.size} bytes, ${totalChunks} 分片`;
  prog.style.display = 'block';
  prog.value = 0;

  // ask server which chunks already uploaded
  let uploaded = [];
  try {
    const r = await fetch(`/upload_status?uploadId=${encodeURIComponent(uploadId)}`);
    const j = await r.json();
    if (j.ok) uploaded = j.uploaded || [];
  } catch (err) {
    console.warn('status err', err);
    uploaded = [];
  }

  // prepare chunks
  const chunks = [];
  for (let i=0;i<totalChunks;i++) {
    if (uploaded.includes(i)) continue; // skip already uploaded
    const start = i * chunkSize;
    const end = Math.min(file.size, start + chunkSize);
    const blob = file.slice(start, end);
    chunks.push({ index: i, blob });
  }

  let completed = uploaded.length;
  prog.max = 100;
  const concurrency = opts.concurrent || 3;
  // upload with concurrency pool
  async function worker() {
    while (chunks.length) {
      const task = chunks.shift();
      try {
        await uploadChunk(task.index, task.blob, uploadId, file.name, totalChunks);
        completed++;
        const percent = Math.round(completed / totalChunks * 100);
        prog.value = percent;
        status.innerText = `上传中: ${percent}% (${completed}/${totalChunks})`;
      } catch (err) {
        // on error, push back and retry later
        console.error('chunk upload failed', err);
        chunks.push(task);
        // delay a bit
        await new Promise(r=>setTimeout(r, 1000));
      }
    }
  }

  const workers = [];
  for (let i=0;i<concurrency;i++) workers.push(worker());
  await Promise.all(workers);

  // after all chunks uploaded, request merge
  status.innerText = '合并分片...';
  const mergeResp = await fetch('/merge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uploadId, filename: file.name, totalChunks })
  });
  const mergeJson = await mergeResp.json();
  if (mergeJson.ok) {
    status.innerText = '上传并合并完成: ' + mergeJson.filename;
    prog.value = 100;
    refreshFiles();
  } else {
    status.innerText = '合并失败: ' + (mergeJson.message || JSON.stringify(mergeJson));
  }
}

function uploadChunk(index, blob, uploadId, filename, totalChunks) {
  const form = new FormData();
  form.append('chunk', blob);
  form.append('uploadId', uploadId);
  form.append('chunkIndex', String(index));
  form.append('totalChunks', String(totalChunks));
  form.append('filename', filename);
  return fetch('/upload_chunk', {
    method: 'POST',
    body: form
  }).then(r => {
    if (!r.ok) throw new Error('upload failed ' + r.status);
    return r.json();
  });
}

async function refreshFiles() {
  try {
    const r = await fetch('/files');
    const j = await r.json();
    if (!j.ok) { filesList.innerHTML = '获取失败'; return; }
    filesList.innerHTML = '';
    j.files.forEach(f => {
      const li = document.createElement('li');
      li.className = 'file-item';
      const a = document.createElement('a');
      a.href = '/files/' + encodeURIComponent(f.name);
      a.innerText = `${f.name} (${(f.size/1024).toFixed(1)} KB)`;
      li.appendChild(a);
      filesList.appendChild(li);
    });
  } catch (err) {
    filesList.innerHTML = '获取失败';
  }
}

refreshFiles();
