/**
 * @param {boolean} _isLoggedIn
 * @param {HTMLElement} contentContainer
 */
export async function VideoEditor(_isLoggedIn, contentContainer) {
  contentContainer.innerHTML = `
    <section class="tool-placeholder" style="max-width: 960px; margin: 2rem auto; padding: 2rem; text-align: center;">
      <h1>Free Online Video Editor</h1>
      <p>Trim, cut, and edit videos in your browser. This tool is coming soon.</p>
    </section>`;
}
