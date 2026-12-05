/**
 * @param {boolean} _isLoggedIn
 * @param {HTMLElement} contentContainer
 */
export async function QrGenerator(_isLoggedIn, contentContainer) {
  contentContainer.innerHTML = `
    <section class="tool-placeholder" style="max-width: 960px; margin: 2rem auto; padding: 2rem; text-align: center;">
      <h1>QR Code Generator &amp; Barcode Studio</h1>
      <p>Create custom QR codes and barcodes. This tool is coming soon.</p>
    </section>`;
}
