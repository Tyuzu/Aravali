import "../../../css/inistyles/adminpage.css";
import {
  getModeratorAppeals,
  updateModeratorAppeal,
  type AppealStatusItem,
} from "../../services/reporting/reportingAPI.js";

export async function AppealReviewPage(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();

  if (!isLoggedIn) {
    contentContainer.appendChild(
      Object.assign(document.createElement("div"), {
        className: "empty-state",
        textContent: "Please log in to review appeals.",
      })
    );
    return;
  }

  const wrapper = document.createElement("div");
  wrapper.className = "admin-panel";
  wrapper.appendChild(
    Object.assign(document.createElement("h2"), { textContent: "Content Appeals" })
  );

  const statusFilter = document.createElement("select");
  for (const [value, label] of [
    ["pending", "Pending"],
    ["approved", "Approved"],
    ["denied", "Denied"],
  ]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    statusFilter.appendChild(option);
  }

  const listHost = document.createElement("div");
  listHost.className = "admin-list";
  wrapper.append(statusFilter, listHost);
  contentContainer.appendChild(wrapper);

  async function render(status = "pending"): Promise<void> {
    listHost.textContent = "Loading...";

    try {
      const appeals = await getModeratorAppeals(status);
      if (appeals.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "No appeals found.";
        listHost.replaceChildren(empty);
        return;
      }

      listHost.replaceChildren();
      appeals.forEach((appeal: AppealStatusItem) => {
        const card = document.createElement("article");
        card.className = "card";

        const title = document.createElement("h3");
        title.textContent = `${appeal.targetType || "Content"} appeal`;

        const user = document.createElement("p");
        user.textContent = `User: ${appeal.userid || appeal.userId || "Unknown user"}`;

        const target = document.createElement("p");
        target.textContent = `Target: ${appeal.targetId || "Unknown"}`;

        const reason = document.createElement("p");
        reason.textContent = `Explanation: ${appeal.reason || "No explanation provided."}`;

        const statusPill = document.createElement("span");
        statusPill.className = "status-text";
        statusPill.textContent = appeal.status || "pending";

        const actions = document.createElement("div");
        actions.className = "update-wrapper";

        const reviewNotes = document.createElement("textarea");
        reviewNotes.rows = 3;
        reviewNotes.placeholder = "Review notes (optional)";
        reviewNotes.value = appeal.reviewNotes || "";

        const appealId = appeal.appealid || appeal.appealId || "";

        if (appeal.status === "pending" && appealId) {
          const approveBtn = document.createElement("button");
          approveBtn.type = "button";
          approveBtn.textContent = "Approve & Restore";

          const denyBtn = document.createElement("button");
          denyBtn.type = "button";
          denyBtn.textContent = "Deny";

          approveBtn.addEventListener("click", async () => {
            approveBtn.disabled = true;
            denyBtn.disabled = true;
            try {
              await updateModeratorAppeal(appealId, {
                status: "approved",
                reviewNotes: reviewNotes.value.trim(),
              });
              await render(statusFilter.value);
            } catch (error) {
              approveBtn.disabled = false;
              denyBtn.disabled = false;
              statusPill.textContent =
                error instanceof Error ? error.message : "Unable to approve appeal.";
            }
          });

          denyBtn.addEventListener("click", async () => {
            approveBtn.disabled = true;
            denyBtn.disabled = true;
            try {
              await updateModeratorAppeal(appealId, {
                status: "denied",
                reviewNotes: reviewNotes.value.trim(),
              });
              await render(statusFilter.value);
            } catch (error) {
              approveBtn.disabled = false;
              denyBtn.disabled = false;
              statusPill.textContent =
                error instanceof Error ? error.message : "Unable to deny appeal.";
            }
          });

          actions.append(reviewNotes, approveBtn, denyBtn);
        } else {
          actions.append(reviewNotes);
          reviewNotes.disabled = true;
        }

        card.append(title, user, target, reason, statusPill, actions);
        listHost.appendChild(card);
      });
    } catch (error) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = error instanceof Error ? error.message : "Unable to load appeals.";
      listHost.replaceChildren(empty);
    }
  }

  statusFilter.addEventListener("change", () => void render(statusFilter.value));
  await render(statusFilter.value);
}
