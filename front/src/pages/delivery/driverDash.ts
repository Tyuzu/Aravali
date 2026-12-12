import "../../../css/inistyles/driverDash.css";
import {
  DriverDashboard,
  DriverRegistration,
  DriverEarnings,
} from "../../services/deliveries/DriverDashboard.js";

export async function DriverDash(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();
  DriverDashboard(contentContainer, isLoggedIn);
}

export async function DriverRegistrationPage(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  if (!isLoggedIn) return;
  await DriverRegistration(contentContainer);
}

export async function DriverEarningsPage(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  if (!isLoggedIn) return;
  await DriverEarnings(contentContainer);
}
