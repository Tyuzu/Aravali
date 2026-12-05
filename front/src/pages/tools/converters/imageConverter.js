/**
 * @param {boolean} _isLoggedIn
 * @param {HTMLElement} contentContainer
 */
export async function ImageConverter(_isLoggedIn, contentContainer) {
  contentContainer.innerHTML = `
    <section class="tool-placeholder" style="max-width: 960px; margin: 2rem auto; padding: 2rem; text-align: center;">
      <h1>Free Online Image Converter</h1>
      <p>Convert images between PNG, JPG, WebP, AVIF, and SVG. This tool is coming soon.</p>
    </section>`;
}
