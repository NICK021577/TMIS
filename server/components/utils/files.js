const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { HTTP_STATUS } = require('../config/constants');
const { AppError } = require('../middleware/errorHandler');

/**
 * Uploaded files are kept on the server's disk under server/uploads/<folder>/, never inside the database.
 * The database keeps `file_ref` (the path inside server/uploads) and the original file name.
 *
 * The web console sends a file as a data URL inside the JSON body:
 *   { name: 'MOA.pdf', data: 'data:application/pdf;base64,JVBERi0...' }
 */
const UPLOAD_ROOT = path.join(__dirname, '..', '..', 'uploads');

const MIME = {
    pdf: 'application/pdf',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    mp4: 'video/mp4',
};

const extOf = (name) => String(name).split('.').pop().toLowerCase();

/**
 * Checks and stores one uploaded file. Returns { file_name, file_ref, size_bytes }.
 * `allowed` is a list of extensions, `maxBytes` the size limit, `label` names the file in error messages.
 */
async function saveUpload(upload, { folder, allowed, maxBytes, label = 'File' }) {
    const name = String(upload?.name ?? '').trim().slice(0, 255);
    const match = /^data:[^;,]*(;base64)?,(.*)$/s.exec(String(upload?.data ?? ''));
    if (!name || !match || !match[1]) throw new AppError(`${label} could not be read. Attach it again.`, HTTP_STATUS.BAD_REQUEST);

    const ext = extOf(name);
    if (allowed && !allowed.includes(ext)) {
        throw new AppError(`${label} must be a ${allowed.map((e) => e.toUpperCase()).join(', ')} file.`, HTTP_STATUS.BAD_REQUEST);
    }

    const bytes = Buffer.from(match[2], 'base64');
    if (!bytes.length) throw new AppError(`${label} is empty.`, HTTP_STATUS.BAD_REQUEST);
    if (maxBytes && bytes.length > maxBytes) {
        throw new AppError(`${label} is larger than ${Math.round(maxBytes / 1048576)} MB.`, HTTP_STATUS.BAD_REQUEST);
    }

    const ref = `${folder}/${crypto.randomUUID()}.${ext}`;
    await fs.mkdir(path.join(UPLOAD_ROOT, folder), { recursive: true });
    await fs.writeFile(path.join(UPLOAD_ROOT, ref), bytes);
    return { file_name: name, file_ref: ref, size_bytes: bytes.length };
}

/** Absolute path of a stored file, refusing anything that points outside server/uploads. */
function uploadPath(ref) {
    const full = path.resolve(UPLOAD_ROOT, String(ref));
    if (!full.startsWith(UPLOAD_ROOT + path.sep)) throw new AppError('File not found', HTTP_STATUS.NOT_FOUND);
    return full;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * A readable page for a file that is listed but not on disk. Files are opened in a browser tab, a preview frame or
 * a download link, never read as JSON, so a page is what the person sees (and it reveals nothing about the server).
 */
function sendMissing(response, fileName) {
    response.status(HTTP_STATUS.NOT_FOUND).type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>File not available</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#f4f6fb;color:#1c2333}
main{max-width:420px;margin:24px;padding:32px;background:#fff;border-radius:18px;box-shadow:0 10px 30px rgba(40,70,160,.12);text-align:center}
h1{font-size:18px;font-weight:600;margin:12px 0 6px}p{font-size:14px;line-height:1.5;color:#5b6478;margin:0}.file{margin-top:14px;font-size:13px;color:#2563d9;word-break:break-all}
.icon{width:44px;height:44px;margin:0 auto;border-radius:12px;background:#eef2fb;display:grid;place-items:center;font-size:22px}</style></head>
<body><main><div class="icon" aria-hidden="true">&#128196;</div><h1>This file is not available</h1>
<p>The record exists, but its file is not stored on the server. Sample records from the demo data have no file, and files can also go missing if the server's storage was reset. Ask the person who uploaded it to upload it again.</p>
<p class="file">${escapeHtml(fileName)}</p></main></body></html>`);
}

/**
 * Sends a stored file. `inline` opens it in the browser (view), otherwise it downloads.
 * A record whose file is not on disk (seeded demo data, or storage that was reset) answers 404 with a readable page.
 */
async function sendUpload(response, ref, fileName, { inline = false } = {}) {
    const full = uploadPath(ref);
    try {
        await fs.access(full);
    } catch {
        sendMissing(response, fileName);
        return;
    }
    const type = MIME[extOf(fileName)] || 'application/octet-stream';
    const safeName = String(fileName).replace(/["\\\r\n]/g, '_');
    response.setHeader('Content-Type', type);
    response.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`);
    response.sendFile(full);
}

/** Deletes a stored file once nothing points to it. Missing files (sample data) are ignored. */
async function removeUpload(ref) {
    if (!ref) return;
    try {
        await fs.unlink(uploadPath(ref));
    } catch {
        // already gone, or never stored (sample data)
    }
}

/** "640 KB" / "1.2 MB", the way the console shows sizes. */
const formatSize = (bytes) => (bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`);

module.exports = { UPLOAD_ROOT, saveUpload, sendUpload, removeUpload, uploadPath, formatSize };
