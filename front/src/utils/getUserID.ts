import { getState } from "../state/state.js";

/** Retrieves the current authenticated user's identifier from memory state. */
export function getUserId(): string {
  const user = getState("user") as
    | { id?: unknown; _id?: unknown; userId?: unknown }
    | string
    | null;
  if (typeof user === "string") {
    const trimmed = user.trim();
    return trimmed || "guest";
  }
  if (!user || typeof user !== "object") {
    return "guest";
  }

  const id = user.id ?? user._id ?? user.userId;
  return id === null || id === undefined ? "guest" : String(id);
}
