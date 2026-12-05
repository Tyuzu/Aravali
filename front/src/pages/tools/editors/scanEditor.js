/**
 * @param {boolean} _isLoggedIn
 * @param {HTMLElement} contentContainer
 */
export async function ScanEditor(_isLoggedIn, contentContainer) {
  contentContainer.innerHTML = `
    <section class="tool-placeholder" style="max-width: 960px; margin: 2rem auto; padding: 2rem; text-align: center;">
      <h1>Online Document Scanner</h1>
      <p>Scan, enhance, and convert documents to PDF. This tool is coming soon.</p>
    </section>`;
}
