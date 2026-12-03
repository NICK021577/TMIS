import { downloadFile } from '../../lib/download';
import { makeCertificatesPdf, toPngData } from '../../lib/pdf';
import { certificateMarkup } from './CertificateCanvas';

/** One PDF with a page per certificate. Each item is the set of props CertificateCanvas takes. */
export async function downloadCertificates(fileName, list) {
  // pictures must travel inside the page, so the agency logo is turned into a data URL first
  const logo = (await toPngData(list[0]?.logo))?.data ?? null;
  const blob = await makeCertificatesPdf(list.map((props) => certificateMarkup({ ...props, logo })));
  downloadFile(`${fileName.replace(/[^\p{L}\p{N}]+/gu, '_')}.pdf`, blob);
}
