/**
 * @param {boolean} _isLoggedIn
 * @param {HTMLElement} contentContainer
 */
export async function DocumentConverter(_isLoggedIn, contentContainer) {
  contentContainer.innerHTML = `
    <section class="tool-placeholder" style="max-width: 960px; margin: 2rem auto; padding: 2rem; text-align: center;">
      <h1>Online Document &amp; eBook Converter</h1>
      <p>Convert PDF, DOCX, Markdown, TXT, EPUB, and CSV files. This tool is coming soon.</p>
    </section>`;
}
