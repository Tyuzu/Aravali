/**
 * @param {boolean} _isLoggedIn
 * @param {HTMLElement} contentContainer
 */
export async function AudioConverter(_isLoggedIn, contentContainer) {
  contentContainer.innerHTML = `
    <section class="tool-placeholder" style="max-width: 960px; margin: 2rem auto; padding: 2rem; text-align: center;">
      <h1>Free Online Audio Converter</h1>
      <p>Convert MP3, WAV, FLAC, AAC, OGG, and extracted audio tracks. This tool is coming soon.</p>
    </section>`;
}
