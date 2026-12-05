/**
 * @param {boolean} _isLoggedIn
 * @param {HTMLElement} contentContainer
 */
export async function ArchiveConverter(_isLoggedIn, contentContainer) {
  contentContainer.innerHTML = `
    <section class="tool-placeholder" style="max-width: 960px; margin: 2rem auto; padding: 2rem; text-align: center;">
      <h1>Online Archive &amp; Compression Tool</h1>
      <p>Create and extract ZIP and TAR archives. This tool is coming soon.</p>
    </section>`;
}
