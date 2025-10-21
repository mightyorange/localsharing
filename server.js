// server.js
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const UPLOAD_DIR = path.resolve(__dirname, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
const PORT = process.env.PORT || 3000;

// serve frontend
app.use('/', express.static(path.join(__dirname, 'public')));

// multer for chunk receiving (field name 'chunk')
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadId = req.body.uploadId;
    if (!uploadId) return cb(new Error('missing uploadId'));
    const dir = path.join(UPLOAD_DIR, uploadId);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    // expect chunkIndex in body
    const idx = req.body.chunkIndex;
    // save as chunk-<idx>
    cb(null, `chunk-${idx}`);
  }
});
const upload = multer({ storage: storage });

// receive one chunk (multipart/form-data, field 'chunk')
app.post('/upload_chunk', upload.single('chunk'), (req, res) => {
  // required fields: uploadId, chunkIndex, totalChunks, filename
  const { uploadId, chunkIndex, totalChunks, filename } = req.body;
  if (!uploadId || chunkIndex === undefined || !totalChunks || !filename) {
    return res.status(400).json({ ok:false, message: 'missing parameters' });
  }
  return res.json({ ok:true, chunkIndex: Number(chunkIndex) });
});

// query which chunks have been uploaded for an uploadId
app.get('/upload_status', (req, res) => {
  const uploadId = req.query.uploadId;
  if (!uploadId) return res.status(400).json({ ok:false, message: 'missing uploadId' });
  const dir = path.join(UPLOAD_DIR, uploadId);
  if (!fs.existsSync(dir)) return res.json({ ok:true, uploaded: [] });
  const files = fs.readdirSync(dir).filter(f => f.startsWith('chunk-'));
  const uploaded = files.map(f => Number(f.split('-')[1])).sort((a,b)=>a-b);
  res.json({ ok:true, uploaded });
});

// merge chunks into final file
app.post('/merge', express.json(), (req, res) => {
  const { uploadId, filename, totalChunks } = req.body;
  if (!uploadId || !filename || !totalChunks) return res.status(400).json({ ok:false, message:'missing params' });
  const dir = path.join(UPLOAD_DIR, uploadId);
  if (!fs.existsSync(dir)) return res.status(400).json({ ok:false, message:'no such uploadId' });

  const finalName = `${Date.now()}-${path.basename(filename)}`;
  const finalPath = path.join(UPLOAD_DIR, finalName);
  const writeStream = fs.createWriteStream(finalPath);

  function appendChunk(i) {
    return new Promise((resolve, reject) => {
      const chunkPath = path.join(dir, `chunk-${i}`);
      if (!fs.existsSync(chunkPath)) return reject(new Error('missing chunk ' + i));
      const rs = fs.createReadStream(chunkPath);
      rs.on('end', resolve);
      rs.on('error', reject);
      rs.pipe(writeStream, { end: false });
    });
  }

  (async () => {
    try {
      for (let i = 0; i < totalChunks; i++) {
        await appendChunk(i);
      }
      writeStream.end();
      // cleanup chunk dir
      fs.rmSync(dir, { recursive: true, force: true });
      res.json({ ok:true, filename: finalName });
    } catch (err) {
      console.error('merge error', err);
      res.status(500).json({ ok:false, message: err.message });
    }
  })();
});

// list uploaded finished files (in uploads root, files not in an uploadId dir)
app.get('/files', (req, res) => {
  const items = fs.readdirSync(UPLOAD_DIR).filter(name => {
    const full = path.join(UPLOAD_DIR, name);
    return fs.statSync(full).isFile();
  }).map(name => {
    const stat = fs.statSync(path.join(UPLOAD_DIR, name));
    return { name, size: stat.size, mtime: stat.mtime };
  });
  res.json({ ok:true, files: items });
});

// download
app.get('/files/:name', (req, res) => {
  const name = req.params.name;
  const full = path.join(UPLOAD_DIR, name);
  if (!fs.existsSync(full)) return res.status(404).send('Not found');
  res.download(full);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on http://0.0.0.0:${PORT}`);
});