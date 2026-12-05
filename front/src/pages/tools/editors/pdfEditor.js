/**
 * @param {boolean} _isLoggedIn
 * @param {HTMLElement} contentContainer
 */
export async function PDFEditor(_isLoggedIn, contentContainer) {
  contentContainer.innerHTML = `
    <section class="tool-placeholder" style="max-width: 960px; margin: 2rem auto; padding: 2rem; text-align: center;">
      <h1>Online PDF Editor</h1>
      <p>Edit, annotate, sign, and rearrange PDF pages. This tool is coming soon.</p>
    </section>`;
}
