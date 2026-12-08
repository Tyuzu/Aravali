import "../../../css/subpages/notifications.css";
import Modal from "../../components/ui/Modal.js";
import { createElement } from "../../components/createElement.js";
import {
  clearAllNotifications,
  getNotifications,
  markAllNotificationsAsRead,
  NotificationItem,
} from "./notifService.js";
import { createNotificationCard, filterNotifications, renderEmptyState } from "./notifRender.js";
import { syncUnreadNotificationState } from "./notifState.js";
import { getUserId } from "../../utils/getUserID.js";

export async function openNotificationsModal(): Promise<void> {
  const userId = getUserId();
  let filter = "all";
  let query = "";

  const content = createElement("div", { class: "notification-modal" });

  const toolbar = createElement("div", { class: "notification-toolbar" });
  const searchInput = createElement("input", {
    class: "notification-search",
    type: "search",
    placeholder: "Search notifications...",
  }) as HTMLInputElement;

  const filterGroup = createElement("div", { class: "notification-filter-group" });
  const allButton = createElement(
    "button",
    {
      class: "notification-filter-btn is-active",
      type: "button",
    },
    ["All"]
  ) as HTMLButtonElement;
  const unreadButton = createElement(
    "button",
    {
      class: "notification-filter-btn",
      type: "button",
    },
    ["Unread"]
  ) as HTMLButtonElement;

  allButton.addEventListener("click", () => {
    filter = "all";
    allButton.classList.add("is-active");
    unreadButton.classList.remove("is-active");
    void render();
  });
  unreadButton.addEventListener("click", () => {
    filter = "unread";
    unreadButton.classList.add("is-active");
    allButton.classList.remove("is-active");
    void render();
  });

  filterGroup.appendChild(allButton);
  filterGroup.appendChild(unreadButton);
  toolbar.appendChild(searchInput);
  toolbar.appendChild(filterGroup);
  content.appendChild(toolbar);

  const tabContentView = createElement("div", { class: "notification-tab-content" });
  content.appendChild(tabContentView);

  searchInput.addEventListener("input", () => {
    query = searchInput.value;
    void render();
  });

  async function render(): Promise<void> {
    tabContentView.replaceChildren();
    tabContentView.appendChild(
      createElement("div", { class: "notification-loading" }, ["Loading..."])
    );

    let notifications: NotificationItem[] = [];
    try {
      notifications = (await getNotifications()) || [];
    } catch (error) {
      console.error("Failed to load notifications:", error);
    }

    const filtered = filterNotifications(notifications, filter, query);
    tabContentView.replaceChildren();

    if (notifications.length && userId) {
      const unreadExists = notifications.some((item) => !item.isRead);
      const actionBar = createElement("div", { class: "notification-action-bar" });

      if (unreadExists) {
        const markAllButton = createElement(
          "button",
          {
            class: "notification-action-bar__btn notification-action-bar__btn--success",
            type: "button",
          },
          ["Mark all read"]
        );
        markAllButton.addEventListener("click", async () => {
          try {
            await markAllNotificationsAsRead();
            syncUnreadNotificationState(0);
            await render();
          } catch (error) {
            console.error("Failed to mark notifications as read:", error);
          }
        });
        actionBar.appendChild(markAllButton);
      }

      const clearButton = createElement(
        "button",
        {
          class: "notification-action-bar__btn notification-action-bar__btn--danger",
          type: "button",
        },
        ["Clear"]
      );
      clearButton.addEventListener("click", async () => {
        if (!confirm("Clear all notifications?")) {
          return;
        }
        try {
          await clearAllNotifications();
          syncUnreadNotificationState(0);
          await render();
        } catch (error) {
          console.error("Failed to clear notifications:", error);
        }
      });
      actionBar.appendChild(clearButton);
      tabContentView.appendChild(actionBar);
    }

    if (!filtered.length) {
      renderEmptyState(
        tabContentView,
        query ? "No matching notifications." : "You're all caught up."
      );
      return;
    }

    const list = createElement("div", { class: "notification-list" });
    filtered.forEach((notification) => {
      list.appendChild(createNotificationCard(notification, userId, () => void render()));
    });
    tabContentView.appendChild(list);
  }

  Modal({ title: "Notifications", content, size: "medium", showCloseButton: true });
  await render();
}
