import { fileUrl } from './api';

/**
 * Files chosen in the console travel to the server as data URLs inside the JSON body ({ name, data }).
 * The server keeps them under server/uploads and answers with their address.
 */

export const MAX_UPLOAD_MB = 10;

/** Reads a chosen File as { name, data }. Rejects files above the size limit with a readable message. */
export function readUpload(file, maxMb = MAX_UPLOAD_MB) {
  return new Promise((resolve, reject) => {
    if (file.size > maxMb * 1048576) { reject(new Error(`“${file.name}” is larger than ${maxMb} MB.`)); return; }
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, data: reader.result });
    reader.onerror = () => reject(new Error(`“${file.name}” could not be read.`));
    reader.readAsDataURL(file);
  });
}

/** Turns the server's file paths (url, downloadUrl) anywhere in a payload into addresses the browser can open. */
export function withFileUrls(value) {
  if (Array.isArray(value)) return value.map(withFileUrls);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, (k === 'url' || k === 'downloadUrl') ? fileUrl(v) : withFileUrls(v)]));
  }
  return value;
}

/** "640 KB" / "1.2 MB" */
export const sizeText = (b) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
