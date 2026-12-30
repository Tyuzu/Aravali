import { CHATDROP_URL, getState } from "../../state/state.js";
import { merechatFetch } from "./api.js";
import { uploadFiles } from "../media/api/mediaApi.js";
import type { ChatMessage } from "./chatSocket.js";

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
  timeoutMs?: number;
  onProgress?: (percent: number) => void;
}

export interface MediaUploadResult {
  mediaid?: string;
  id?: string | number;
  filename?: string;
  extn?: string;
  extension?: string;
  url?: string;
  mimeType?: string;
  size?: number;
  error?: unknown;
  [key: string]: unknown;
}

export interface UploadStoreState {
  status: UploadStatus;
  progress?: number;
}

export interface CustomError extends Error {
  status?: number;
}

export interface FailedUploadItem {
  file: File;
  reason: string;
  retry: () => Promise<void>;
}

export interface UploadBatchReport {
  batchId: string;
  skippedCount: number;
  uploadedCount: number;
  messages: ChatMessage[];
  failed: FailedUploadItem[];
  canceled: boolean;
}

export interface UploadAttachmentHooks {
  onStart?: (batchId: string, fileCount: number) => void;
  onProgress?: (batchId: string, percent: number) => void;
  onComplete?: (batchId: string, report: UploadBatchReport) => void;
  onError?: (batchId: string, message: string) => void;
}

/* ───────────────────────────────────────── */
/* Store & Constants                        */
/* ───────────────────────────────────────── */

export const FILEDROP_URL = CHATDROP_URL;
const DEFAULT_UPLOAD_TIMEOUT_MS = 60_000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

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
    const xhr = this.controllers[id];
    if (xhr) {
      delete this.controllers[id];
      xhr.abort();
    }
  },

  abortAll(): void {
    const ids = Object.keys(this.controllers);
    for (const id of ids) {
      this.abort(id);
    }
  },

  clearState(id: string): void {
    delete this.controllers[id];
    delete this.state[id];
  },
};

/* ───────────────────────────────────────── */
/* Helpers                                   */
/* ───────────────────────────────────────── */

function extractExtension(filename: string): string {
  const clean = filename.split(/[?#]/)[0] || "";
  const match = clean.match(/\.[^.]+$/);
  return match ? match[0].toLowerCase() : "";
}

function parseUploadResponse(responseText: string): MediaUploadResult {
  const trimmed = responseText.trim();
  if (!trimmed) {
    return {};
  }
  const parsed: unknown = JSON.parse(trimmed);
  if (Array.isArray(parsed)) {
    return (parsed[0] as MediaUploadResult) || {};
  }
  return (parsed as MediaUploadResult) || {};
}

async function attachSingleUploadedMedia(
  chatid: string,
  file: File,
  result: MediaUploadResult
): Promise<ChatMessage> {
  const filename = String(result.filename || result.url || "").trim();
  if (!filename) {
    throw new Error("Missing uploaded filename");
  }

  const extension =
    String(result.extension || result.extn || "").trim() || extractExtension(filename);

  const form = new FormData();
  form.append("mediaid", String(result.mediaid ?? result.id ?? filename));
  form.append("savedname", filename);
  form.append("extn", extension);
  form.append(
    "mimeType",
    file.type || (extension === ".png" ? "image/png" : "image/jpeg")
  );
  form.append("fileSize", String(file.size || result.size || 0));

  return await merechatFetch<ChatMessage>(
    `/merechats/chat/${encodeURIComponent(chatid)}/upload`,
    "POST",
    form
  );
}

/* ───────────────────────────────────────── */
/* Upload Implementation                    */
/* ───────────────────────────────────────── */

export function uploadFile(u: UploadItem): Promise<MediaUploadResult> {
  return new Promise((resolve, reject) => {
    if (!FILEDROP_URL) {
      UploadStore.update(u.id, { status: "error" });
      reject(new Error("Upload endpoint is not configured"));
      return;
    }

    // Abort any prior in-flight XHR sharing this ID so controllers don't leak
    if (UploadStore.controllers[u.id]) {
      UploadStore.abort(u.id);
    }

    const xhr = new XMLHttpRequest();
    UploadStore.controllers[u.id] = xhr;

    const formData = new FormData();
    const key = (u.key || "file").toLowerCase();
    const entityId = u.entityId === undefined || u.entityId === null ? "" : String(u.entityId);

    formData.append(key, u.file);
    formData.append("entityType", u.entityType);
    formData.append("entityId", entityId);

    xhr.timeout = u.timeoutMs ?? DEFAULT_UPLOAD_TIMEOUT_MS;

    UploadStore.update(u.id, {
      status: "uploading",
      progress: 0,
    });

    xhr.upload.onprogress = (e: ProgressEvent) => {
      if (e.lengthComputable && e.total > 0) {
        const percent = Math.round((e.loaded / e.total) * 100);

        UploadStore.update(u.id, {
          progress: percent,
        });

        if (typeof u.onProgress === "function") {
          u.onProgress(percent);
        }
      }
    };

    xhr.onload = () => {
      delete UploadStore.controllers[u.id];

      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = parseUploadResponse(xhr.responseText);

          UploadStore.update(u.id, {
            status: "done",
            progress: 100,
          });

          resolve(data);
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

    xhr.ontimeout = () => {
      delete UploadStore.controllers[u.id];
      UploadStore.update(u.id, { status: "error" });
      const error: CustomError = new Error("Upload timed out");
      error.status = 408;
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

export async function uploadAttachment(
  chatid: string,
  fileInput: HTMLInputElement,
  hooks: UploadAttachmentHooks = {}
): Promise<UploadBatchReport> {
  const batchId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const files = Array.from(fileInput.files || []);

  const report: UploadBatchReport = {
    batchId,
    skippedCount: 0,
    uploadedCount: 0,
    messages: [],
    failed: [],
    canceled: false,
  };

  if (files.length === 0) {
    return report;
  }

  const validFiles = files.filter(
    (file) => file.type.startsWith("image/") && file.size <= MAX_IMAGE_BYTES
  );
  report.skippedCount = files.length - validFiles.length;

  try {
    if (validFiles.length === 0) {
      hooks.onError?.(batchId, "Please select image files smaller than 10 MB.");
      return report;
    }

    hooks.onStart?.(batchId, validFiles.length);
    hooks.onProgress?.(batchId, 5);

    const uploaded = (await uploadFiles(validFiles, {
      entityType: "chat",
      entityId: chatid,
      concurrency: 3,
      retry: 1,
      key: "photo",
    })) as MediaUploadResult[];

    hooks.onProgress?.(batchId, 75);

    const aligned = uploaded.length === validFiles.length;

    for (let index = 0; index < uploaded.length; index++) {
      const result = uploaded[index];
      const sourceFile = aligned ? validFiles[index] : undefined;

      if (!result || ("error" in result && result.error)) {
        const targetFile = sourceFile ?? validFiles[0];
        if (!targetFile) continue;

        report.failed.push({
          file: targetFile,
          reason: String(result?.error || "Upload failed"),
          retry: async () => {
            const retried = (await uploadFiles([targetFile], {
              entityType: "chat",
              entityId: chatid,
              concurrency: 1,
              retry: 0,
              key: "photo",
            })) as MediaUploadResult[];
            const first = retried[0];
            if (!first || ("error" in first && first.error)) {
              throw new Error(String(first?.error || "Retry upload failed"));
            }
            await attachSingleUploadedMedia(chatid, targetFile, first);
          },
        });
        continue;
      }

      const fileForMeta = sourceFile ?? validFiles[index] ?? files[0];
      if (!fileForMeta) continue;

      try {
        const message = await attachSingleUploadedMedia(chatid, fileForMeta, result);
        report.messages.push(message);
        report.uploadedCount += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to attach media";
        report.failed.push({
          file: fileForMeta,
          reason: message,
          retry: async () => {
            await attachSingleUploadedMedia(chatid, fileForMeta, result);
          },
        });
      }
    }

    hooks.onProgress?.(batchId, 100);
    hooks.onComplete?.(batchId, report);
    return report;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Image upload failed.";
    if (/abort|cancel/i.test(message)) {
      report.canceled = true;
    }
    hooks.onError?.(batchId, message);
    return report;
  } finally {
    fileInput.value = "";
  }
}