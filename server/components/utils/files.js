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

/**
 * Sends a stored file. `inline` opens it in the browser (view), otherwise it downloads.
 * Seeded demo records have no file on disk; those answer 404 with a readable message.
 */
async function sendUpload(response, ref, fileName, { inline = false } = {}) {
    const full = uploadPath(ref);
    try {
        await fs.access(full);
    } catch {
        throw new AppError('This file is not stored on the server (sample data).', HTTP_STATUS.NOT_FOUND);
    }
    const type = MIME[extOf(fileName)] || 'application/octet-stream';
    const safeName = String(fileName).replace(/["\\\r\n]/g, '_');
    response.setHeader('Content-Type', type);
    response.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`);
    response.sendFile(full);
}

/** "640 KB" / "1.2 MB", the way the console shows sizes. */
const formatSize = (bytes) => (bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`);

module.exports = { UPLOAD_ROOT, saveUpload, sendUpload, uploadPath, formatSize };
