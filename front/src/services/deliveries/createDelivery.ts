import "../../../css/inistyles/deliverypage.css";
import { createElement } from "../../components/createElement.js";
import { createFormGroup } from "../../components/form/createFormGroupEnhanced.js";
import Button from "../../components/base/Button.js";
import Notify from "../../components/ui/Notify.js";
import { createDeliveryRequest } from "../../services/deliveries/deliveriesApi.js";
import { navigate } from "../../routes/navigate.js";

// --- INTERFACES & TYPES ---
interface ValidatableElement extends HTMLElement {
  validate?: () => boolean;
}

export async function CreateDelivery(
  container?: HTMLElement | null,
  isLoggedIn?: boolean | HTMLElement | null
): Promise<void> {
  const contentContainer =
    container && typeof container === "object" && container.nodeType
      ? container
      : isLoggedIn && typeof isLoggedIn === "object" && (isLoggedIn as HTMLElement).nodeType
        ? (isLoggedIn as HTMLElement)
        : null;

  if (!contentContainer) {
    console.error("CreateDelivery: Missing DOM container element.");
    return;
  }

  contentContainer.replaceChildren(); // Clear existing content

  // Dynamic form submit handler
  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    const formElement = e.target as HTMLFormElement;

    // Validate form inputs programmatically before sending network requests
    const inputs = Array.from(
      formElement.querySelectorAll("input, textarea, select")
    ) as ValidatableElement[];
    let isFormValid = true;

    inputs.forEach((input) => {
      if (typeof input.validate === "function") {
        const isValid = input.validate();
        if (!isValid) {
          isFormValid = false;
        }
      }
    });

    if (!isFormValid) {
      Notify("Please correct the validation errors in the form.", { type: "error" });
      return;
    }

    const submitButton = formElement.querySelector<HTMLButtonElement>("#btn-submit-delivery");
    if (submitButton?.disabled) return;

    const formData = new FormData(formElement);
    const pickupLatCheck = String(formData.get("pickupLat") || "").trim();
    const pickupLngCheck = String(formData.get("pickupLng") || "").trim();
    const dropoffLatCheck = String(formData.get("dropoffLat") || "").trim();
    const dropoffLngCheck = String(formData.get("dropoffLng") || "").trim();
    if (
      (pickupLatCheck === "") !== (pickupLngCheck === "") ||
      (dropoffLatCheck === "") !== (dropoffLngCheck === "")
    ) {
      Notify("Provide both latitude and longitude for each location, or leave both blank.", {
        type: "error",
      });
      return;
    }

    const buildLocation = (address: unknown, lat: string, lng: string) => {
      const location: { address: string; lat?: number; lng?: number } = {
        address: String(address || ""),
      };
      if (lat !== "" && lng !== "") {
        location.lat = Number(lat);
        location.lng = Number(lng);
      }
      return location;
    };

    const expiresValue = String(formData.get("expiresAt") || "").trim();
    const payoutValue = String(formData.get("payout") || "").trim();
    const weightValue = String(formData.get("packageWeight") || "").trim();

    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "Submitting...";
      submitButton.setAttribute("aria-busy", "true");
    }

    try {
      let expiresAt: string | undefined;
      if (expiresValue) {
        const expiresDate = new Date(expiresValue);
        if (!Number.isFinite(expiresDate.getTime()) || expiresDate.getTime() <= Date.now()) {
          Notify("Job expiry must be a valid future date.", { type: "error" });
          return;
        }
        expiresAt = expiresDate.toISOString();
      }

      const payout = payoutValue ? Number(payoutValue) : undefined;
      const packageWeight = weightValue ? Number(weightValue) : undefined;
      if (payout !== undefined && (!Number.isFinite(payout) || payout < 0)) {
        Notify("Payout must be a valid non-negative amount.", { type: "error" });
        return;
      }
      if (packageWeight !== undefined && (!Number.isFinite(packageWeight) || packageWeight < 0)) {
        Notify("Package weight must be a valid non-negative number.", { type: "error" });
        return;
      }

      const payload = {
        pickup_loc: buildLocation(formData.get("pickupAddress"), pickupLatCheck, pickupLngCheck),
        dropoff_loc: buildLocation(
          formData.get("dropoffAddress"),
          dropoffLatCheck,
          dropoffLngCheck
        ),
        pickup_contact: String(formData.get("pickupContact") || "").trim() || undefined,
        dropoff_contact: String(formData.get("dropoffContact") || "").trim() || undefined,
        receiver_id: String(formData.get("receiverId") || "").trim() || undefined,
        payout,
        package_weight: packageWeight,
        vehicle_type: String(formData.get("vehicleType") || "").trim() || undefined,
        is_fragile: formData.get("isFragile") === "on",
        expires_at: expiresAt,
      };

      const res = await createDeliveryRequest(payload);
      const deliveryId = res?.deliveryid ?? res?.id;
      Notify("Delivery scheduled successfully!", { type: "success" });

      if (deliveryId) {
        navigate(`/delivery/${deliveryId}`);
      } else {
        navigate("/deliveries");
      }
    } catch (err: unknown) {
      Notify(err instanceof Error ? err.message : "Failed to schedule delivery", { type: "error" });
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = "Submit Delivery Order";
        submitButton.removeAttribute("aria-busy");
      }
    }
  };

  const validateAddress = (val: unknown): string | null => {
    const strVal = String(val || "");
    if (!strVal.trim()) {
      return "Address is required.";
    }
    if (strVal.trim().length < 5) {
      return "Address must be at least 5 characters long.";
    }
    return null;
  };

  // Reusable latitude/longitude validator callback
  const validateCoordinate = (val: unknown, isLatitude: boolean): string | null => {
    if (val === "" || val === null || val === undefined) {
      return null;
    }
    const num = Number(val);
    if (isNaN(num)) {
      return "Must be a valid number.";
    }
    if (isLatitude && (num < -90 || num > 90)) {
      return "Latitude must be between -90 and 90.";
    }
    if (!isLatitude && (num < -180 || num > 180)) {
      return "Longitude must be between -180 and 180.";
    }
    return null;
  };

  // --- Form Group Declarations ---

  // Pickup Fields
  const pickupAddressGroup = createFormGroup({
    type: "text",
    id: "pickupAddress",
    name: "pickupAddress",
    label: "Pickup Address",
    placeholder: "Enter pickup location...",
    required: true,
    validator: validateAddress,
    validationTrigger: "both",
  });

  const pickupLatGroup = createFormGroup({
    type: "number",
    id: "pickupLat",
    name: "pickupLat",
    label: "Pickup Latitude (Optional)",
    placeholder: "e.g. 37.7749",
    validator: (value) => validateCoordinate(value, true),
    additionalProps: { step: "any" },
  });

  const pickupLngGroup = createFormGroup({
    type: "number",
    id: "pickupLng",
    name: "pickupLng",
    label: "Pickup Longitude (Optional)",
    placeholder: "e.g. -122.4194",
    validator: (val) => validateCoordinate(val, false),
    additionalProps: { step: "any" },
  });

  // Dropoff Fields
  const dropoffAddressGroup = createFormGroup({
    type: "textarea",
    id: "dropoffAddress",
    name: "dropoffAddress",
    label: "Dropoff Address",
    placeholder: "Enter full dropoff address details...",
    required: true,
    validator: validateAddress,
    validationTrigger: "both",
    additionalProps: { rows: "3" },
  });

  const dropoffLatGroup = createFormGroup({
    type: "number",
    id: "dropoffLat",
    name: "dropoffLat",
    label: "Dropoff Latitude (Optional)",
    placeholder: "e.g. 37.7749",
    validator: (value) => validateCoordinate(value, true),
    additionalProps: { step: "any" },
  });

  const dropoffLngGroup = createFormGroup({
    type: "number",
    id: "dropoffLng",
    name: "dropoffLng",
    label: "Dropoff Longitude (Optional)",
    placeholder: "e.g. -122.4194",
    validator: (val) => validateCoordinate(val, false),
    additionalProps: { step: "any" },
  });

  const receiverIdGroup = createFormGroup({
    type: "text",
    id: "receiverId",
    name: "receiverId",
    label: "Receiver Account ID (Optional)",
    placeholder: "Account/user ID of the receiver",
  });

  const pickupContactGroup = createFormGroup({
    type: "tel",
    id: "pickupContact",
    name: "pickupContact",
    label: "Pickup Contact (Optional)",
    placeholder: "Phone number",
  });

  const dropoffContactGroup = createFormGroup({
    type: "tel",
    id: "dropoffContact",
    name: "dropoffContact",
    label: "Dropoff Contact (Optional)",
    placeholder: "Phone number",
  });

  const payoutGroup = createFormGroup({
    type: "number",
    id: "payout",
    name: "payout",
    label: "Payout (Optional)",
    placeholder: "0.00",
    additionalProps: { step: "0.01", min: "0" },
  });

  const packageWeightGroup = createFormGroup({
    type: "number",
    id: "packageWeight",
    name: "packageWeight",
    label: "Package Weight kg (Optional)",
    placeholder: "e.g. 2.5",
    additionalProps: { step: "0.1", min: "0" },
  });

  const vehicleTypeGroup = createFormGroup({
    type: "select",
    id: "vehicleType",
    name: "vehicleType",
    label: "Vehicle Type",
    placeholder: "Select a vehicle",
    options: [
      { value: "bike", label: "Bike" },
      { value: "car", label: "Car" },
      { value: "van", label: "Van" },
      { value: "truck", label: "Truck" },
    ],
  });

  const expiresAtGroup = createFormGroup({
    type: "datetime-local",
    id: "expiresAt",
    name: "expiresAt",
    label: "Job Expiry (Optional)",
  });

  const fragileGroup = createFormGroup({
    type: "checkbox",
    id: "isFragile",
    name: "isFragile",
    label: "Fragile Package",
  });

  // Submit Button using the object-configuration syntax
  const submitButton = Button({
    title: "Submit Delivery Order",
    id: "btn-submit-delivery",
    classes: "btn-primary",
    type: "submit",
  });

  // Assemble Form DOM tree
  const form = createElement(
    "form",
    {
      class: "delivery-form",
      events: { submit: handleSubmit },
    },
    [
      createElement("h2", {}, ["Schedule New Delivery"]),

      // Pickup Details Section
      pickupAddressGroup,
      createElement("div", { class: "form-row" }, [pickupLatGroup, pickupLngGroup]),
      pickupContactGroup,

      // Dropoff Details Section
      dropoffAddressGroup,
      createElement("div", { class: "form-row" }, [dropoffLatGroup, dropoffLngGroup]),
      dropoffContactGroup,
      receiverIdGroup,

      createElement("div", { class: "form-row" }, [payoutGroup, packageWeightGroup]),
      createElement("div", { class: "form-row" }, [vehicleTypeGroup, expiresAtGroup]),
      fragileGroup,

      submitButton,
    ]
  );

  const pageWrapper = createElement("div", { class: "create-section" }, [
    createElement(
      "button",
      {
        class: "back-link",
        events: { click: () => history.back() },
      },
      ["← Back"]
    ),
    form,
  ]);

  contentContainer.appendChild(pageWrapper);
}

export default CreateDelivery;
