/**
 * @param {boolean} _isLoggedIn
 * @param {HTMLElement} contentContainer
 */
export async function VideoConverter(_isLoggedIn, contentContainer) {
  contentContainer.innerHTML = `
    <section class="tool-placeholder" style="max-width: 960px; margin: 2rem auto; padding: 2rem; text-align: center;">
      <h1>Free Online Video Converter</h1>
      <p>Convert videos to MP4, MOV, MKV, AVI, and GIF. This tool is coming soon.</p>
    </section>`;
}
