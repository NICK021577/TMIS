import { useEffect, useState } from 'react';
import { Button, Icon, KeyValue, Modal } from '../ui';
import { downloadFile, downloadPlaceholder } from '../../lib/download';

/** Fired when a download fails; App shows it as a toast (callers do not need to pass notify). */
export const DOWNLOAD_FAILED = 'unifyle:download-failed';

const MIME_BY_EXT = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const mimeOf = (doc) => doc.mime ?? MIME_BY_EXT[String(doc.file ?? '').split('.').pop().toLowerCase()];

/**
 * Saves a document without leaving the page. Stored files are fetched from the server first, so a file that is
 * not on the server shows a message instead of replacing the console with an error page.
 */
export async function downloadDoc(doc) {
  const href = doc.downloadUrl ?? doc.url;
  if (!href) {
    downloadPlaceholder(doc.file, [doc.type ? `Type: ${doc.type}` : '', doc.size ? `Size: ${doc.size}` : '', doc.uploaded ? `Uploaded: ${doc.uploaded}` : ''].filter(Boolean));
    return true;
  }
  try {
    const res = await fetch(href, { credentials: 'include' });
    if (!res.ok) throw new Error(res.status === 404 ? `“${doc.file}” is not available on the server.` : `“${doc.file}” could not be downloaded.`);
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: doc.file });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
  } catch (err) {
    window.dispatchEvent(new CustomEvent(DOWNLOAD_FAILED, { detail: err.message || 'The file could not be downloaded.' }));
    return false;
  }
}

/**
 * DocumentPreviewModal — view any document, output or attachment without leaving the page.
 * PDFs and images are shown inside the window; other types can be downloaded. A file that is listed but not on the
 * server says so here.
 *   doc       { file, type, size, uploaded, url (view), downloadUrl, mime }
 *   details   extra rows under the preview
 *   onRemove  optional Remove button for attachments the person may delete
 */
export default function DocumentPreviewModal({ doc, onClose, notify, details = [], onRemove }) {
  const mime = mimeOf(doc);
  const isImage = mime?.startsWith('image/');
  const isPdf = mime === 'application/pdf';
  const showable = !!doc.url && (isImage || isPdf);
  // 'checking' until the server confirms the file exists, then 'ok' or 'missing'
  const [state, setState] = useState(doc.url ? 'checking' : 'missing');

  useEffect(() => {
    if (!doc.url) return undefined;
    let live = true;
    fetch(doc.url, { method: 'HEAD', credentials: 'include' })
      .then((res) => live && setState(res.ok ? 'ok' : 'missing'))
      .catch(() => live && setState('missing'));
    return () => { live = false; };
  }, [doc.url]);

  return (
    <Modal
      title={doc.file}
      subtitle={[doc.type, doc.size].filter(Boolean).join(' · ') || 'Preview'}
      onClose={onClose}
      width={showable && state === 'ok' ? 860 : 640}
      footer={
        <>
          {onRemove ? <Button variant="ghost" icon="trash" className="text-danger hover:text-danger" onClick={onRemove}>Remove</Button> : <span />}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>Close</Button>
            <Button icon="download" disabled={state !== 'ok' && !!doc.url} onClick={async () => { if (await downloadDoc(doc)) notify?.(`Downloading ${doc.file}`); }}>Download</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4 pb-2">
        <div className="glass-inset grid min-h-[260px] place-items-center overflow-hidden rounded-2xl p-3">
          {state === 'checking' ? (
            <span className="flex items-center gap-2 text-[13px] text-ink-500"><Icon name="clock" size={15} />Loading…</span>
          ) : state === 'missing' ? (
            <div className="max-w-[340px] text-center">
              <span className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-ink-100 text-ink-500"><Icon name="file" size={19} /></span>
              <strong className="block text-[14px] font-medium text-ink-950">This file is not available</strong>
              <p className="mt-1 text-xs leading-relaxed text-ink-500">The record exists, but its file is not stored on the server. Sample records from the demo data have no file. Ask the person who uploaded it to upload it again.</p>
            </div>
          ) : isImage ? (
            <img src={doc.url} alt={doc.file} className="max-h-[520px] rounded-lg object-contain" />
          ) : isPdf ? (
            <iframe title={doc.file} src={doc.url} className="h-[560px] w-full rounded-lg border-0 bg-white" />
          ) : (
            <div className="max-w-[340px] text-center">
              <span className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-brand-100 text-brand-700"><Icon name="file" size={19} /></span>
              <strong className="block text-[14px] font-medium text-ink-950">No preview for this file type</strong>
              <p className="mt-1 text-xs leading-relaxed text-ink-500">PDFs and images open here. Download this file to open it on your computer.</p>
            </div>
          )}
        </div>
        <KeyValue rows={[
          ['File name', doc.file],
          ['Type', doc.type ?? '—'],
          ['Size', doc.size ?? '—'],
          ['Uploaded', doc.uploaded ?? '—'],
          ...details,
        ]} />
      </div>
    </Modal>
  );
}

export { downloadFile };
