import { listRoleRequests } from "./roleManagement.js";
import { navigate } from "../../routes/navigate.js";
import { getModeratorAppeals, getModeratorReports } from "../reporting/reportingAPI.js";
import { listModeratorApplications } from "./moderatorManagement.js";
import { listCoupons } from "./couponManagement.js";

/**
 * @param {HTMLElement} container
 * @param {boolean} isLoggedIn
 * @returns {Promise<void>}
 */
export async function displayAdminDash(container: HTMLElement, isLoggedIn: boolean): Promise<void> {
  container.replaceChildren();

  const panel = document.createElement("div");
  panel.className = "admin-panel";

  const heading = document.createElement("h2");
  heading.textContent = "Admin Dashboard";
  panel.appendChild(heading);

  if (!isLoggedIn) {
    const msg = document.createElement("div");
    msg.className = "empty-state";
    msg.textContent = "Please log in to access the admin dashboard.";
    panel.appendChild(msg);
    container.appendChild(panel);
    return;
  }

  const actions = document.createElement("div");
  actions.className = "admin-actions";

  const roleRequestBtn = document.createElement("button");
  roleRequestBtn.type = "button";
  roleRequestBtn.className = "admin-action-button";
  roleRequestBtn.textContent = "Review Role Requests";
  roleRequestBtn.addEventListener("click", () => navigate("/admin/role-requests"));

  const moderatorBtn = document.createElement("button");
  moderatorBtn.type = "button";
  moderatorBtn.className = "admin-action-button";
  moderatorBtn.textContent = "Review Moderator Applications";
  moderatorBtn.addEventListener("click", () => navigate("/admin/moderator-applications"));

  const couponBtn = document.createElement("button");
  couponBtn.type = "button";
  couponBtn.className = "admin-action-button";
  couponBtn.textContent = "Manage Coupons";
  couponBtn.addEventListener("click", () => navigate("/admin/coupons"));

  const reportsBtn = document.createElement("button");
  reportsBtn.type = "button";
  reportsBtn.className = "admin-action-button";
  reportsBtn.textContent = "View Reports";
  reportsBtn.addEventListener("click", () => navigate("/admin/reports"));

  const appealsBtn = document.createElement("button");
  appealsBtn.type = "button";
  appealsBtn.className = "admin-action-button";
  appealsBtn.textContent = "View Appeals";
  appealsBtn.addEventListener("click", () => navigate("/admin/appeals"));

  actions.appendChild(roleRequestBtn);
  actions.appendChild(moderatorBtn);
  actions.appendChild(couponBtn);
  actions.appendChild(reportsBtn);
  actions.appendChild(appealsBtn);
  panel.appendChild(actions);

  const summary = document.createElement("div");
  summary.className = "admin-list";
  panel.appendChild(summary);

  try {
    const requests = await listRoleRequests();
    const pending = requests.filter((item) => item?.status === "pending").length;
    const approved = requests.filter((item) => item?.status === "approved").length;
    const rejected = requests.filter((item) => item?.status === "rejected").length;

    const reports = await getModeratorReports("all");
    const appeals = await getModeratorAppeals("all");
    const moderatorApplications = await listModeratorApplications();
    const coupons = await listCoupons();

    const pendingReports = reports.filter((item) => item?.status === "pending").length;
    const pendingAppeals = appeals.filter((item) => item?.status === "pending").length;
    const pendingModeratorApplications = moderatorApplications.filter(
      (item) => item?.status === "pending"
    ).length;
    const activeCoupons = coupons.filter((item) => item?.active).length;

    const cards = [
      { label: "Pending Role Requests", value: pending },
      { label: "Approved Role Requests", value: approved },
      { label: "Rejected Role Requests", value: rejected },
      { label: "Total Role Requests", value: requests.length },
      { label: "Pending Moderator Applications", value: pendingModeratorApplications },
      { label: "Total Moderator Applications", value: moderatorApplications.length },
      { label: "Pending Reports", value: pendingReports },
      { label: "Total Reports", value: reports.length },
      { label: "Pending Appeals", value: pendingAppeals },
      { label: "Total Appeals", value: appeals.length },
      { label: "Active Coupons", value: activeCoupons },
      { label: "Total Coupons", value: coupons.length },
    ];

    cards.forEach((card) => {
      const item = document.createElement("div");
      item.className = "card";
      const label = document.createElement("strong");
      label.textContent = card.label;
      const value = document.createElement("div");
      value.textContent = String(card.value);
      item.replaceChildren(label, value);
      summary.appendChild(item);
    });
  } catch (error) {
    const errorBox = document.createElement("div");
    errorBox.className = "empty-state";
    errorBox.textContent = "Unable to load admin summary right now.";
    summary.appendChild(errorBox);
    console.error("Failed to load admin dashboard summary", error);
  }

  container.appendChild(panel);
}
