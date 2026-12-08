import { apiFetch } from "../../api/api.js";
import { uploadFiles } from "../media/api/mediaApi.js";

export interface MerchItem {
  merchid: string | number;
  name: string;
  price: number;
  discount?: number;
  stock: number | string;
  merch_pic?: string;
  [key: string]: unknown;
}

export interface MerchApiResponse<T = unknown> {
  success?: boolean;
  data?: T;
  message?: string;
  [key: string]: unknown;
}

export async function fetchMerchById(
  merchId: string | number
): Promise<MerchApiResponse<MerchItem>> {
  return await apiFetch<MerchApiResponse<MerchItem>>(
    `/merch/${encodeURIComponent(String(merchId))}`,
    "GET"
  );
}

export async function fetchMerchForEntity(
  entityType: string,
  entityId: string | number
): Promise<MerchApiResponse<MerchItem[]>> {
  return await apiFetch<MerchApiResponse<MerchItem[]>>(`/merch/${entityType}/${entityId}`);
}

export async function createMerchItem(
  entityType: string,
  eventId: string | number,
  payload: Record<string, unknown>
): Promise<MerchApiResponse<{ merchid?: string | number; [key: string]: unknown }>> {
  return await apiFetch<MerchApiResponse<{ merchid?: string | number; [key: string]: unknown }>>(
    `/merch/${entityType}/${eventId}`,
    "POST",
    payload
  );
}

export async function updateMerchItem(
  entityType: string,
  eventId: string | number,
  merchId: string | number,
  payload: Record<string, unknown>
): Promise<MerchApiResponse> {
  return await apiFetch<MerchApiResponse>(
    `/merch/${entityType}/${eventId}/${merchId}`,
    "PUT",
    payload
  );
}

export async function deleteMerchItem(
  entityType: string,
  eventId: string | number,
  merchId: string | number
): Promise<MerchApiResponse> {
  return await apiFetch<MerchApiResponse>(`/merch/${entityType}/${eventId}/${merchId}`, "DELETE");
}

export async function fetchMerchDetails(
  entityType: string,
  eventId: string | number,
  merchId: string | number
): Promise<MerchApiResponse<MerchItem>> {
  return await apiFetch<MerchApiResponse<MerchItem>>(
    `/merch/${entityType}/${eventId}/${merchId}`,
    "GET"
  );
}

export async function confirmMerchPurchase(
  entityType: string,
  entityId: string | number,
  merchId: string | number,
  payload: Record<string, unknown>
): Promise<MerchApiResponse> {
  return await apiFetch<MerchApiResponse>(
    `/merch/${entityType}/${entityId}/${merchId}/confirm-purchase`,
    "POST",
    payload
  );
}

export async function addMerchandise(
  entityType: string,
  eventId: string | number,
  _merchList?: HTMLElement
): Promise<MerchApiResponse<{ merchid?: string | number; [key: string]: unknown }>> {
  const form = document.getElementById("add-merch-form") as HTMLFormElement | null;

  if (!form) {
    throw new Error("Merchandise form not found.");
  }

  const formData = new FormData(form);
  const payload: Record<string, unknown> = {
    name: String(formData.get("merch-name") ?? "").trim(),
    price: Number(formData.get("merch-price") ?? 0),
    discount: Number(formData.get("merch-discount") ?? 0) || 0,
    stock: Number(formData.get("merch-stock") ?? 0),
  };

  const file = formData.get("merch-image");
  if (file instanceof File && file.size > 0) {
    const uploads = await uploadFiles([file], {
      entityType: "merch",
      entityId: "",
      key: "thumb",
    });

    const upload = uploads[0];
    if (!upload || "error" in upload) {
      const uploadError =
        upload && "error" in upload && typeof upload.error === "string"
          ? upload.error
          : "Merch image upload failed.";
      throw new Error(uploadError);
    }

    if (typeof upload.filename === "string" && upload.filename.trim()) {
      payload.merch_pic = upload.filename.trim();
    } else {
      throw new Error("Merch image upload did not return a filename.");
    }
  }

  return await createMerchItem(entityType, eventId, payload);
}
