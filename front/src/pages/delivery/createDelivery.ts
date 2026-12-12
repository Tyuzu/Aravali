import { CreateDelivery } from "../../services/deliveries/createDelivery.js";

export async function Createdelivery(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();
  await CreateDelivery(contentContainer, isLoggedIn);
}
