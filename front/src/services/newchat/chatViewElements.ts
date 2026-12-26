import { createElement } from "../../components/createElement.js";

export interface SoundPreference {
  tone?: string;
}

export interface InputRowElements {
  inputRow: HTMLElement;
  inputField: HTMLInputElement;
  sendButton: HTMLButtonElement;
}

export interface UploadElements {
  fileInput: HTMLInputElement;
  uploadButton: HTMLButtonElement;
  dropZone: HTMLElement;
  progressBar: HTMLProgressElement;
  previewList: HTMLElement;
  clearPreviews: () => void;
}

export type SoundToneType = "messageTone" | "notificationTone";

export function clearContainer(container: HTMLElement): void {
  while (container.firstChild) {
    container.removeChild(container.firstChild);
  }
}

export function createInputRow(getSocket: () => WebSocket | null): InputRowElements {
  const inputField = createElement("input", {
    type: "text",
    placeholder: "Type a message…",
    id: "messageInput",
    class: "message-input",
  }) as HTMLInputElement;

  function sendMessage(): void {
    const content = inputField.value.trim();

    if (!content) {
      return;
    }

    const socket = getSocket();
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }

    socket.send(
      JSON.stringify({
        action: "chat",
        content,
      })
    );

    inputField.value = "";
    sendButton.disabled = true;
    inputField.focus();
  }

  inputField.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      sendMessage();
    }
  });

  const sendButton = createElement(
    "button",
    {
      type: "button",
      class: "send-button",
      disabled: true,
      events: {
        click: sendMessage as EventListener,
      },
    },
    ["Send"]
  ) as HTMLButtonElement;

  inputField.addEventListener("input", () => {
    const socket = getSocket();
    const hasText = inputField.value.trim().length > 0;
    const isOpen = Boolean(socket && socket.readyState === WebSocket.OPEN);
    sendButton.disabled = !(hasText && isOpen);
  });

  const inputRow = createElement("div", { class: "input-row" }, [
    inputField,
    sendButton,
  ]) as HTMLElement;

  return {
    inputRow,
    inputField,
    sendButton,
  };
}

export function createChatSoundControls(
  _chatid: string | number,
  messagePreference?: SoundPreference,
  notificationPreference?: SoundPreference,
  onToneChange?: (toneType: SoundToneType, tone: string) => void
): HTMLElement {
  const container = createElement("details", {
    class: "chat-sound-controls",
  }) as HTMLDetailsElement;

  const summary = createElement(
    "summary",
    {
      class: "chat-sound-summary",
      "aria-label": "Chat sound settings",
    },
    ["♫", createElement("span", {}, ["Sound"])]
  );

  container.append(summary);

  const buildOptions = (currentVal?: string): HTMLElement[] => [
    createElement(
      "option",
      { value: "default", ...(currentVal === "default" && { selected: true }) },
      ["Default"]
    ) as HTMLElement,
    createElement(
      "option",
      { value: "chime", ...(currentVal === "chime" && { selected: true }) },
      ["Chime"]
    ) as HTMLElement,
    createElement(
      "option",
      { value: "sharp", ...(currentVal === "sharp" && { selected: true }) },
      ["Sharp"]
    ) as HTMLElement,
  ];

  const messageTone = createElement(
    "label",
    {
      class: "chat-sound-control",
    },
    [
      "Message tone",
      createElement(
        "select",
        {
          events: {
            change: ((e: Event) => {
              const target = e.target as HTMLSelectElement;
              onToneChange?.("messageTone", target.value);
            }) as EventListener,
          },
        },
        buildOptions(messagePreference?.tone)
      ),
    ]
  ) as HTMLElement;

  const notificationTone = createElement(
    "label",
    {
      class: "chat-sound-control",
    },
    [
      "Notification tone",
      createElement(
        "select",
        {
          events: {
            change: ((e: Event) => {
              const target = e.target as HTMLSelectElement;
              onToneChange?.("notificationTone", target.value);
            }) as EventListener,
          },
        },
        buildOptions(notificationPreference?.tone)
      ),
    ]
  ) as HTMLElement;

  const panel = createElement(
    "div",
    {
      class: "chat-sound-panel",
    },
    [messageTone, notificationTone]
  );

  container.append(panel);
  return container;
}

export function createUploadElements(): UploadElements {
  let dragDepth = 0;
  let objectUrls: string[] = [];

  const fileInput = createElement("input", {
    type: "file",
    accept: "image/*",
    class: "file-input",
    multiple: true,
  }) as HTMLInputElement;

  const uploadButton = createElement(
    "button",
    {
      type: "button",
      class: "upload-button",
    },
    ["Upload"]
  ) as HTMLButtonElement;

  const previewList = createElement("div", {
    class: "upload-preview-list",
    style: {
      display: "none",
    },
  }) as HTMLElement;

  function revokeUrls(): void {
    for (const url of objectUrls) {
      URL.revokeObjectURL(url);
    }
    objectUrls = [];
  }

  function renderPreviews(files: FileList | null): void {
    revokeUrls();
    clearContainer(previewList);

    if (!files || files.length === 0) {
      previewList.style.display = "none";
      return;
    }

    const imageFiles = Array.from(files).filter((file) =>
      file.type.startsWith("image/")
    );

    if (imageFiles.length === 0) {
      previewList.style.display = "none";
      return;
    }

    previewList.style.display = "flex";

    imageFiles.forEach((file) => {
      const url = URL.createObjectURL(file);
      objectUrls.push(url);

      const img = createElement("img", {
        src: url,
        alt: file.name,
        class: "upload-preview-thumb",
      }) as HTMLImageElement;

      const removeBtn = createElement(
        "button",
        {
          type: "button",
          class: "upload-preview-remove",
          "aria-label": `Remove ${file.name}`,
          events: {
            click: ((e: Event) => {
              e.stopPropagation();

              const current = fileInput.files;
              if (!current) return;

              const dt = new DataTransfer();

              Array.from(current).forEach((f) => {
                if (f !== file) {
                  dt.items.add(f);
                }
              });

              fileInput.files = dt.files;
              renderPreviews(fileInput.files);
            }) as EventListener,
          },
        },
        ["×"]
      );

      const item = createElement(
        "div",
        { class: "upload-preview-item" },
        [img, removeBtn]
      );

      previewList.append(item);
    });
  }

  function clearPreviews(): void {
    fileInput.value = "";
    renderPreviews(null);
  }

  fileInput.addEventListener("change", () => {
    renderPreviews(fileInput.files);
  });

  const dropZone = createElement(
    "div",
    {
      class: "drop-zone",
      events: {
        click: (() => {
          fileInput.click();
        }) as EventListener,
        dragenter: ((e: DragEvent) => {
          e.preventDefault();
          e.stopPropagation();
          dragDepth += 1;
          dropZone.classList.add("drag-over");
        }) as EventListener,
        dragover: ((e: DragEvent) => {
          e.preventDefault();
          e.stopPropagation();
          dropZone.classList.add("drag-over");
        }) as EventListener,
        dragleave: ((e: DragEvent) => {
          e.preventDefault();
          e.stopPropagation();
          dragDepth = Math.max(0, dragDepth - 1);
          if (dragDepth === 0) {
            dropZone.classList.remove("drag-over");
          }
        }) as EventListener,
        drop: ((e: DragEvent) => {
          e.preventDefault();
          e.stopPropagation();
          dragDepth = 0;
          dropZone.classList.remove("drag-over");

          if (e.dataTransfer && e.dataTransfer.files.length > 0) {
            fileInput.files = e.dataTransfer.files;
            renderPreviews(fileInput.files);
          }
        }) as EventListener,
      },
    },
    ["Drag & drop files here or click to browse"]
  ) as HTMLElement;

  const progressBar = createElement("progress", {
    value: 0,
    max: 100,
    class: "upload-progress",
    style: {
      display: "none",
    },
  }) as HTMLProgressElement;

  return {
    fileInput,
    uploadButton,
    dropZone,
    progressBar,
    previewList,
    clearPreviews,
  };
}

export function disableInputs(
  elements: (HTMLInputElement | HTMLButtonElement | null)[]
): void {
  elements.forEach((el) => {
    if (el) {
      el.disabled = true;
    }
  });
}