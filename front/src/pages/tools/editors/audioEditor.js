/**
 * @param {boolean} _isLoggedIn
 * @param {HTMLElement} contentContainer
 */
export async function AudioEditor(_isLoggedIn, contentContainer) {
  contentContainer.innerHTML = `
    <section class="tool-placeholder" style="max-width: 960px; margin: 2rem auto; padding: 2rem; text-align: center;">
      <h1>Free Online Audio Editor</h1>
      <p>Cut, trim, mix, and export audio tracks. This tool is coming soon.</p>
    </section>`;
}
