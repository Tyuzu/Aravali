import "../../../css/inistyles/deliveryTrack.css";
import { DeliveryTracking } from "../../services/deliveries/DeliveryTracking.js";

export async function TrackDelivery(
  isLoggedIn: boolean,
  params: Record<string, string | undefined>,
  contentContainer: HTMLElement
): Promise<void> {
  const deliveryId = params.id;
  if (!deliveryId) {
    contentContainer.replaceChildren("Missing delivery ID.");
    return;
  }
  await DeliveryTracking(contentContainer, deliveryId, isLoggedIn);
}
