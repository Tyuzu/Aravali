/**
 * @param {boolean} _isLoggedIn
 * @param {HTMLElement} contentContainer
 */
export async function MediaCompressor(_isLoggedIn, contentContainer) {
  contentContainer.innerHTML = `
    <section class="tool-placeholder" style="max-width: 960px; margin: 2rem auto; padding: 2rem; text-align: center;">
      <h1>Free Media Compressor</h1>
      <p>Reduce image, video, and PDF file sizes. This tool is coming soon.</p>
    </section>`;
}
