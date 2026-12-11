import { CHATDROP_URL, getState } from "../../state/state.js";
import { merechatFetch } from "./api.js";
import { uploadFiles } from "../media/api/mediaApi.js";

/* ───────────────────────────────────────── */
/* Types & Interfaces                       */
/* ───────────────────────────────────────── */

export type UploadStatus = "idle" | "uploading" | "done" | "error" | "canceled";

export interface UploadItem {
  id: string;
  file: File;
  key?: string;
  entityType: string;
  entityId?: string | number;
  onProgress?: (percent: number) => void;
}

export interface MediaUploadResult {
  mediaid?: string;
  filename: string;
  extension: string;
  url?: string;
  mimeType?: string;
  size?: number;
  [key: string]: unknown;
}

export interface UploadStoreState {
  status: UploadStatus;
  progress?: number;
}

export interface CustomError extends Error {
  status?: number;
}

/* ───────────────────────────────────────── */
/* Store & Constants                        */
/* ───────────────────────────────────────── */

export const FILEDROP_URL = CHATDROP_URL;

export const UploadStore = {
  controllers: {} as Record<string, XMLHttpRequest>,
  state: {} as Record<string, UploadStoreState>,

  update(id: string, updates: Partial<UploadStoreState>): void {
    this.state[id] = {
      ...this.state[id],
      ...updates,
    };
  },

  abort(id: string): void {
    if (this.controllers[id]) {
      this.controllers[id].abort();
      delete this.controllers[id];
    }
  },
};

/* ───────────────────────────────────────── */
/* Upload Implementation                    */
/* ───────────────────────────────────────── */

export function uploadFile(u: UploadItem): Promise<MediaUploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();

    UploadStore.controllers[u.id] = xhr;

    const formData = new FormData();
    const key = (u.key || "file").toLowerCase();

    formData.append(key, u.file);
    formData.append("entityType", u.entityType);
    formData.append("entityId", String(u.entityId || ""));

    UploadStore.update(u.id, {
      status: "uploading",
      progress: 0,
    });

    xhr.upload.onprogress = (e: ProgressEvent) => {
      if (e.lengthComputable) {
        const percent = Math.round((e.loaded / e.total) * 100);

        UploadStore.update(u.id, {
          progress: percent,
        });

        // Trigger individual callback if supplied by call-site
        if (typeof u.onProgress === "function") {
          u.onProgress(percent);
        }
      }
    };

    xhr.onload = () => {
      delete UploadStore.controllers[u.id];

      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText);

          UploadStore.update(u.id, {
            status: "done",
            progress: 100,
          });

          resolve(Array.isArray(data) ? data[0] : data);
        } catch {
          UploadStore.update(u.id, { status: "error" });
          reject(new Error("Invalid FILEDROP response"));
        }
        return;
      }

      UploadStore.update(u.id, { status: "error" });

      const error: CustomError = new Error(xhr.responseText || xhr.statusText || "Upload failed");

      error.status = xhr.status;
      reject(error);
    };

    xhr.onerror = () => {
      delete UploadStore.controllers[u.id];
      UploadStore.update(u.id, { status: "error" });
      reject(new Error("Network error"));
    };

    xhr.onabort = () => {
      delete UploadStore.controllers[u.id];
      UploadStore.update(u.id, { status: "canceled" });
      reject(new Error("Upload canceled"));
    };

    xhr.open("POST", FILEDROP_URL);

    const token = getState("token") as string | undefined;
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }

    xhr.send(formData);
  });
}

export async function uploadAttachment(chatid: string, fileInput: HTMLInputElement): Promise<void> {
  const files = Array.from(fileInput.files || []);
  if (files.length === 0) {
    return;
  }

  const maxBytes = 10 * 1024 * 1024;
  const validFiles = files.filter(
    (file) => file.type.startsWith("image/") && file.size <= maxBytes
  );

  if (validFiles.length === 0) {
    alert("Please select an image file smaller than 10 MB.");
    fileInput.value = "";
    return;
  }

  if (validFiles.length !== files.length) {
    alert("Some files were skipped. Only images up to 10 MB are supported.");
  }

  try {
    const uploaded = await uploadFiles(validFiles, {
      entityType: "chat",
      entityId: chatid,
      concurrency: 3,
      retry: 1,
      key: "photo",
    });

    for (let index = 0; index < uploaded.length; index++) {
      const result = uploaded[index];
      if (!result || "error" in result) {
        continue;
      }

      const filename = String(result.filename || result.url || "").trim();
      if (!filename) {
        continue;
      }

      const sourceFile = validFiles[index];
      const extension = String(
        result.extension || result.extn || filename.match(/\.[^.]+$/)?.[0] || ""
      );
      const form = new FormData();
      form.append("mediaid", String(result.mediaid || result.id || filename));
      form.append("savedname", filename);
      form.append("extn", extension);
      form.append(
        "mimeType",
        sourceFile?.type || (filename.match(/\.png$/i) ? "image/png" : "image/jpeg")
      );
      form.append("fileSize", String(sourceFile?.size || result.size || 0));

      await merechatFetch(`/merechats/chat/${encodeURIComponent(chatid)}/upload`, "POST", form);
    }

    fileInput.value = "";
  } catch (error) {
    console.error("Chat image upload failed", error);
    alert("Image upload failed.");
  }
}
