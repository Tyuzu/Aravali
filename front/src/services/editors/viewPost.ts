import { createElement } from "../../components/createElement.js";

export type MediaType = "image" | "gallery" | "video" | "audio" | "pdf";

export interface PostData {
  id: string;
  title: string;
  type: MediaType;
  mediaUrls: string[];
  description?: string;
}

/**
 * Dynamic Post Viewer Page Component supporting single/multi images, video, audio, and PDF.
 */
export function displayPostView(
  isLoggedIn: boolean,
  postId: string,
  contentContainer: HTMLElement,
  postData?: PostData // Optional post data payload
): void {
  const container = createElement("div", { class: "post-view-container" }, []);

  const titleText = postData ? postData.title : `Media Post #${postId}`;
  const header = createElement("h2", { class: "editor-header" }, [titleText]);

  const descText = postData?.description || "Viewing shared media creation and community post details.";
  const description = createElement("p", { class: "editor-description" }, [descText]);

  const contentCard = createElement("div", { class: "post-content-card" }, []);

  // Default to a placeholder single image if no data is provided yet
  const mediaType: MediaType = postData?.type || "image";
  const urls = postData?.mediaUrls || ["https://via.placeholder.com/800x500?text=Loading+Media..."];

  switch (mediaType) {
    case "image": {
      const img = createElement("img", {
        src: urls[0],
        class: "post-single-media-image",
        alt: "Post media"
      });
      contentCard.appendChild(img);
      break;
    }
    case "gallery": {
      const galleryGrid = createElement("div", { class: "post-gallery-grid" }, []);
      urls.forEach((url, index) => {
        const img = createElement("img", {
          src: url,
          class: "post-gallery-thumbnail",
          alt: `Gallery image ${index + 1}`
        });
        galleryGrid.appendChild(img);
      });
      contentCard.appendChild(galleryGrid);
      break;
    }
    case "video": {
      const video = createElement("video", {
        controls: "true",
        class: "post-media-video",
        preload: "metadata"
      });
      const source = createElement("source", { src: urls[0], type: "video/mp4" });
      video.appendChild(source);
      contentCard.appendChild(video);
      break;
    }
    case "audio": {
      const audioWrapper = createElement("div", { class: "post-audio-wrapper" }, []);
      const audio = createElement("audio", {
        controls: "true",
        class: "post-media-audio"
      });
      const source = createElement("source", { src: urls[0], type: "audio/mpeg" });
      audio.appendChild(source);
      audioWrapper.appendChild(audio);
      contentCard.appendChild(audioWrapper);
      break;
    }
    case "pdf": {
      const iframe = createElement("iframe", {
        src: urls[0],
        class: "post-pdf-viewer",
        title: "PDF Document Viewer"
      });
      contentCard.appendChild(iframe);
      break;
    }
    default: {
      contentCard.appendChild(
        createElement("p", {}, [`Unsupported media format or fetching content for post ID: ${postId}...`])
      );
    }
  }

  container.appendChild(header);
  container.appendChild(description);
  container.appendChild(contentCard);

  contentContainer.replaceChildren(container);
}