import "../../../css/subpages/vendors.css";
import { hireVendors } from "../../services/vendors/vendors.js";

export async function Vendors(isLoggedIn: boolean, contentContainer: HTMLElement): Promise<void> {
  contentContainer.replaceChildren();
  await hireVendors(contentContainer, false, isLoggedIn);
}
