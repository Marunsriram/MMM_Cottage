/**
 * js/modules/invoices/invoice.pdf.js
 *
 * "Download PDF" — captures the SAME HTML that invoice.render.js
 * produces for the on-screen Preview (via html2canvas), then embeds
 * that capture into a jsPDF document. This is deliberate: there is no
 * separate, hand-drawn PDF layout here anymore — the preview and the
 * downloaded/shared PDF are now guaranteed to be the same design,
 * because they're built from the exact same renderInvoiceHtml() output.
 *
 * Flow: renderInvoiceHtml() -> offscreen DOM -> html2canvas capture ->
 * jsPDF image embed -> save.
 *
 * Logo/UPI QR are pre-loaded as data URLs before rendering, both so the
 * images are guaranteed fully loaded before capture (per requirement)
 * and so html2canvas doesn't hit a CORS-tainted-canvas failure trying
 * to read pixels from a cross-origin Drive URL.
 */

import { renderInvoiceHtml } from './invoice.render.js';

async function toDataUrl(url) {
  if (!url) return '';
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/png');
  } catch (err) {
    return ''; // CORS-blocked or failed to load — invoice still generates without it
  }
}

/**
 * Renders the invoice into an off-screen container and returns it,
 * with every <img> guaranteed fully decoded before resolving — the
 * explicit "ensure images are fully loaded before PDF capture" step.
 */
async function buildCaptureElement(booking, settings) {
  const [logoDataUrl, qrDataUrl] = await Promise.all([
    toDataUrl(settings.logoUrl),
    toDataUrl(settings.upiQrUrl)
  ]);

  // Same settings object, just with the two image URLs swapped for
  // already-loaded data URLs — renderInvoiceHtml()'s output is otherwise
  // untouched, so this is still the exact same design/markup as Preview.
  const settingsForCapture = {
    ...settings,
    logoUrl: logoDataUrl || (settings.logoUrl ? settings.logoUrl : ''),
    upiQrUrl: qrDataUrl || (settings.upiQrUrl ? settings.upiQrUrl : '')
  };

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-9999px';
  container.style.top = '0';
  container.style.width = '794px'; // ~A4 width at 96dpi, for good PDF proportions
  container.style.background = '#ffffff';
  container.innerHTML = renderInvoiceHtml(booking, settingsForCapture, { forPrint: true });
  document.body.appendChild(container);

  const images = Array.from(container.querySelectorAll('img'));
  await Promise.all(images.map((img) => {
    if (img.complete) return Promise.resolve();
    return new Promise((resolve) => {
      img.onload = resolve;
      img.onerror = resolve; // don't block the whole PDF over one broken image
    });
  }));
  // decode() gives an extra guarantee the browser has fully rasterized
  // each image, not just fired the load event.
  await Promise.all(images.map((img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve())));

  return container;
}

export async function generateInvoicePdf(booking, settings = {}) {
  const jspdfLib = window.jspdf;
  if (!jspdfLib || !jspdfLib.jsPDF) {
    throw new Error('PDF library did not load. Check your internet connection and try again.');
  }
  if (!window.html2canvas) {
    throw new Error('PDF rendering library did not load. Check your internet connection and try again.');
  }

  const container = await buildCaptureElement(booking, settings);

  let canvas;
  try {
    canvas = await window.html2canvas(container, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff'
    });
  } finally {
    container.remove();
  }

  const { jsPDF } = jspdfLib;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pdfWidth = doc.internal.pageSize.getWidth();
  const pdfHeight = doc.internal.pageSize.getHeight();

  const imgData = canvas.toDataURL('image/png');
  const imgWidth = pdfWidth;
  const imgHeight = (canvas.height * imgWidth) / canvas.width;

  let heightLeft = imgHeight;
  let position = 0;

  doc.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
  heightLeft -= pdfHeight;

  // Same design spans multiple PDF pages if the captured invoice is
  // taller than one A4 page (long remarks, etc.) — each subsequent page
  // draws the same full image shifted up so the next slice lines up.
  while (heightLeft > 0) {
    position = heightLeft - imgHeight;
    doc.addPage();
    doc.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
    heightLeft -= pdfHeight;
  }

  doc.save(`invoice-${booking.invoiceNumber || booking.bookingId}.pdf`);
}
