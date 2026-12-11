// workerRouter.ts

import { getState } from "../../../state/state";
import { displayWorkerProfile } from "./displayWorkerProfile";
import { displayManageWorkerProfile } from "./displayManageWorkerProfile";
import { displayCreateOrEditBaitoProfile } from "../create/createBaitoProfile";
import { getWorker } from "../api.js";
import { createElement } from "../../../components/createElement.js";
import { Worker } from "./WorkerModal";

/**
 * Main entry point - routes to correct interface based on user role
 */
export async function displayWorkerPage(
  contentContainer: HTMLElement,
  isLoggedIn: boolean,
  workerId: string | number
): Promise<void> {
  const userState = getState("user");
  const authState = getState("auth");
  const currentUser =
    typeof userState === "string"
      ? userState
      : (typeof userState?.userid === "string" || typeof userState?.userid === "number"
        ? userState.userid
        : authState?.user && typeof authState.user === "object"
          ? ((authState.user as { userid?: string | number }).userid ?? null)
          : typeof authState?.user === "string" || typeof authState?.user === "number"
            ? authState.user
            : null);

  // Fetch worker to check ownership
  let worker: Worker | null = null;
  try {
    worker = (await getWorker(workerId)) as Worker;
  } catch (_e) {
    contentContainer.replaceChildren(
      createElement("p", { class: "error-msg" }, ["⚠️ Failed to load worker profile."])
    );
    return;
  }

  if (!worker) {
    contentContainer.replaceChildren(
      createElement("p", { class: "error-msg" }, ["⚠️ Worker profile not found."])
    );
    return;
  }

  // Route based on ownership
  if (worker.userid === currentUser) {
    // Worker viewing their own profile - show management interface
    await displayManageWorkerProfile(contentContainer, isLoggedIn, workerId, worker);
  } else {
    // Other user viewing this worker - show hirer interface
    await displayWorkerProfile(contentContainer, isLoggedIn, workerId, worker);
  }
}

export function displayCreateBaitoProfile(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> | void {
  return displayCreateOrEditBaitoProfile(isLoggedIn, contentContainer, "create");
}

export function displayEditBaitoProfile(
  isLoggedIn: boolean,
  contentContainer: HTMLElement,
  workerId: string | number
): Promise<void> | void {
  return displayCreateOrEditBaitoProfile(isLoggedIn, contentContainer, "edit", workerId);
}
