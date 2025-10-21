# Node.js Resumable Chunked Upload Server

This repository provides a minimal Node.js + Express server and a small frontend that supports resumable chunked uploads (client-side slicing + server-side merge).

## Features
- Client splits files into chunks and uploads each chunk.
- Server stores chunks under `uploads/<uploadId>/chunk-<index>`.
- `/upload_status?uploadId=...` returns which chunk indices are already uploaded (for resume).
- `/upload_chunk` accepts a single chunk (multipart/form-data, field `chunk`).
- `/merge` will merge the chunks into a final file and clean up the chunk directory.
- Simple frontend: `public/index.html` + `public/upload.js`.

## Run
1. Install dependencies:
```bash
npm install
```

2. Start server:
```bash
npm start
```

3. From another machine on the same LAN, open:
```
http://<your-host-ip>:3000/
```

## Notes & Tips
- Default chunk size in the frontend is 1MB (1048576 bytes). You can change it before uploading.
- `uploadId` is generated on the client from `name-size-lastModified`. If you upload the same file multiple times, the same uploadId will be reused — change strategy if necessary.
- No authentication in this example (per user request). If deploying beyond a trusted LAN, add auth and HTTPS.
- For very large files or high concurrency, consider using checksums for chunks, backpressure, and better retry strategies.

# localsharing
