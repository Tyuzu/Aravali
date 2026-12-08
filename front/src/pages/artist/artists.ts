import "../../../css/inistyles/artists.css";
import { displayArtists } from "../../services/artist/artists.js";

async function Artists(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();
  displayArtists(contentContainer, isLoggedIn);
}

export { Artists };
