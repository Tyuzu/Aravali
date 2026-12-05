/**
 * @param {boolean} _isLoggedIn
 * @param {HTMLElement} contentContainer
 */
export async function OcrScanner(_isLoggedIn, contentContainer) {
  contentContainer.innerHTML = `
    <section class="tool-placeholder" style="max-width: 960px; margin: 2rem auto; padding: 2rem; text-align: center;">
      <h1>Image to Text OCR Converter</h1>
      <p>Extract editable text from documents and screenshots. This tool is coming soon.</p>
    </section>`;
}
