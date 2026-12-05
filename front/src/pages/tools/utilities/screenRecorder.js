/**
 * @param {boolean} _isLoggedIn
 * @param {HTMLElement} contentContainer
 */
export async function ScreenRecorder(_isLoggedIn, contentContainer) {
  contentContainer.innerHTML = `
    <section class="tool-placeholder" style="max-width: 960px; margin: 2rem auto; padding: 2rem; text-align: center;">
      <h1>Online Screen &amp; Webcam Recorder</h1>
      <p>Capture your screen, browser window, or webcam. This tool is coming soon.</p>
    </section>`;
}
