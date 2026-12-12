import "../../../css/inistyles/deliverypage.css";
import { displayDelivery } from "../../services/deliveries/displayDelivery.js";

export async function Delivery(
  isLoggedIn: boolean,
  params: Record<string, string | undefined>,
  contentContainer: HTMLElement
): Promise<void> {
  const deliveryId = params.id;
  if (!deliveryId) {
    contentContainer.replaceChildren("Missing delivery ID.");
    return;
  }
  await displayDelivery(contentContainer, deliveryId);
}
