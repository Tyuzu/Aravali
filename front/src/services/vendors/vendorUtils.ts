export interface VendorRecord {
  vendorid?: string | number;
  vendor_id?: string | number;
  vendorId?: string | number;
  id?: string | number;
  name?: string;
  full_name?: string;
  fullname?: string;
  business_name?: string;
  title?: string;
  rating?: number | string;
  category?: string;
  [key: string]: unknown;
}

export function normalizeVendorList(response: unknown): VendorRecord[] {
  if (Array.isArray(response)) {
    return response.filter(
      (item): item is VendorRecord => Boolean(item) && typeof item === "object"
    );
  }
  if (!response || typeof response !== "object") {
    return [];
  }

  const record = response as Record<string, unknown>;
  for (const key of ["vendors", "data", "items", "results"] as const) {
    if (Array.isArray(record[key])) {
      return record[key].filter(
        (item): item is VendorRecord => Boolean(item) && typeof item === "object"
      );
    }
  }
  return [];
}

export function getVendorId(vendor: VendorRecord | null | undefined): string | null {
  if (!vendor) return null;
  const value = vendor.vendorid ?? vendor.vendor_id ?? vendor.vendorId ?? vendor.id;
  return value === null || value === undefined ? null : String(value);
}

export function getVendorName(vendor: VendorRecord): string {
  return (
    vendor.name ??
    vendor.full_name ??
    vendor.fullname ??
    vendor.business_name ??
    vendor.title ??
    "Unnamed Vendor"
  );
}

export function normalizeErrorMessage(error: unknown): string {
  if (!error) return "";
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message || "";
  if (typeof error === "object") {
    const errObj = error as Record<string, unknown>;
    for (const key of ["message", "error", "details", "msg"] as const) {
      if (typeof errObj[key] === "string") return errObj[key];
    }
  }
  return "";
}

export function isValidEmail(email?: string): boolean {
  if (!email) {
    return true;
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

export function formatRequestStatus(status?: string): string {
  if (!status) {
    return "Pending";
  }
  switch (String(status).toLowerCase()) {
    case "pending":
      return "Request Pending";
    case "accepted":
    case "hired":
      return "Already Hired ✓";
    case "completed":
      return "Completed";
    case "cancelled":
      return "Cancelled";
    default:
      return status;
  }
}
