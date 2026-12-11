import { createElement } from "../../components/createElement.js";
import { createTabs } from "../../utils/persistTabs.js";
import { displayOrders } from "../crops/orders/orders.js";
import { displayMyFarm } from "../crops/farm/myFarms.js";
import { getFarmDashboard } from "./api.js";

export async function displayDash(content: HTMLElement, isLoggedIn: boolean): Promise<void> {
  content.replaceChildren();

  if (!isLoggedIn) {
    content.appendChild(
      createElement("div", { class: "dash-guest" }, [
        createElement("h2", {}, ["Welcome to your Dashboards"]),
        createElement("p", {}, [
          "Log in to view all your dashboards.",
        ]),
      ])
    );
    return;
  }

}
