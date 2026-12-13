import "../../../css/inistyles/adminpage.css";
import {
  getModeratorReports,
  softDeleteReportedEntity,
  updateModeratorReport,
  type ReportItem,
} from "../../services/reporting/reportingAPI.js";

export async function ReportReviewPage(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();

  if (!isLoggedIn) {
    contentContainer.appendChild(
      Object.assign(document.createElement("div"), {
        className: "empty-state",
        textContent: "Please log in to review reports.",
      })
    );
    return;
  }

  const wrapper = document.createElement("div");
  wrapper.className = "admin-panel";
  wrapper.appendChild(
    Object.assign(document.createElement("h2"), { textContent: "Content Reports" })
  );

  const statusFilter = document.createElement("select");
  for (const [value, label] of [
    ["pending", "Pending"],
    ["resolved", "Resolved"],
    ["rejected", "Rejected"],
    ["all", "All"],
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
      const reports = await getModeratorReports(status);
      if (reports.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "No reports found.";
        listHost.replaceChildren(empty);
        return;
      }

      listHost.replaceChildren();
      reports.forEach((report: ReportItem) => {
        const card = document.createElement("article");
        card.className = "report-card card";

        const title = document.createElement("h3");
        title.textContent = `${report.targetType || "Content"}: ${report.targetId || "Unknown"}`;

        const reporter = document.createElement("p");
        reporter.textContent = `Reported by: ${report.reportedBy || "Unknown user"}`;

        const reason = document.createElement("p");
        reason.textContent = `Reason: ${report.reason || "No reason provided"}`;

        const details = document.createElement("p");
        details.textContent = `Details: ${report.notes || "None"}`;

        const statusPill = document.createElement("span");
        statusPill.className = `status-text status-${report.status}`;
        statusPill.textContent = report.status;

        const actions = document.createElement("div");
        actions.className = "update-wrapper";

        const reviewNotes = document.createElement("textarea");
        reviewNotes.rows = 3;
        reviewNotes.placeholder = "Review notes (optional)";
        reviewNotes.value = report.reviewNotes || "";

        const resolveBtn = document.createElement("button");
        resolveBtn.type = "button";
        resolveBtn.textContent = "Resolve";
        resolveBtn.disabled = report.status !== "pending";

        const rejectBtn = document.createElement("button");
        rejectBtn.type = "button";
        rejectBtn.textContent = "Reject Report";
        rejectBtn.disabled = report.status !== "pending";

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.textContent = "Remove Content";
        deleteBtn.disabled = report.status !== "pending";

        const reportId = report.id || report.reportId || report.reportid || "";

        resolveBtn.addEventListener("click", async () => {
          if (!reportId) return;
          resolveBtn.disabled = true;
          try {
            await updateModeratorReport(reportId, {
              status: "resolved",
              reviewNotes: reviewNotes.value.trim(),
            });
            await render(statusFilter.value);
          } catch (error) {
            resolveBtn.disabled = false;
            statusPill.textContent =
              error instanceof Error ? error.message : "Unable to resolve report.";
          }
        });

        rejectBtn.addEventListener("click", async () => {
          if (!reportId) return;
          rejectBtn.disabled = true;
          try {
            await updateModeratorReport(reportId, {
              status: "rejected",
              reviewNotes: reviewNotes.value.trim(),
            });
            await render(statusFilter.value);
          } catch (error) {
            rejectBtn.disabled = false;
            statusPill.textContent =
              error instanceof Error ? error.message : "Unable to reject report.";
          }
        });

        deleteBtn.addEventListener("click", async () => {
          if (!report.targetId || !report.targetType) return;
          deleteBtn.disabled = true;
          try {
            await softDeleteReportedEntity(report.targetType, report.targetId);
            if (reportId) {
              await updateModeratorReport(reportId, {
                status: "resolved",
                reviewNotes: reviewNotes.value.trim() || "Reported content removed.",
              });
            }
            await render(statusFilter.value);
          } catch (error) {
            deleteBtn.disabled = false;
            statusPill.textContent =
              error instanceof Error ? error.message : "Unable to remove content.";
          }
        });

        actions.append(reviewNotes, resolveBtn, rejectBtn, deleteBtn);
        card.append(title, reporter, reason, details, statusPill, actions);
        listHost.appendChild(card);
      });
    } catch (error) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = error instanceof Error ? error.message : "Unable to load reports.";
      listHost.replaceChildren(empty);
    }
  }

  statusFilter.addEventListener("change", () => void render(statusFilter.value));
  await render(statusFilter.value);
}
