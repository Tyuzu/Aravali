import { createElement } from "../../components/createElement.js";
import { navigate } from "../../routes/navigate.js";
import { createPlace } from "./placeService.js";
import Notify from "../../components/ui/Notify.js";
import { createFormGroup } from "../../components/form/createFormGroupEnhanced.js";
import type * as Leaflet from "leaflet";

declare global {
  interface Window {
    L?: typeof Leaflet;
  }
}

async function loadLeafletFromCdn(): Promise<typeof Leaflet> {
  if (window.L) return window.L;

  return await new Promise((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>("script[data-leaflet-cdn]");
    const script = existingScript ?? document.createElement("script");
    if (!existingScript) {
      script.dataset.leafletCdn = "true";
      script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.crossOrigin = "";
      document.head.appendChild(script);
    }
    script.addEventListener("load", () => {
      if (window.L) resolve(window.L);
      else reject(new Error("Leaflet failed to load from CDN"));
    }, { once: true });
    script.addEventListener("error", () => reject(new Error("Unable to load Leaflet CDN script")), { once: true });
  });
}

interface CategoryMap {
  [key: string]: string[];
}

interface FormOption {
  value: string;
  label: string;
}

interface FieldConfig {
  label: string;
  type: string;
  id: string;
  placeholder?: string;
  required?: boolean;
  additionalProps?: Record<string, unknown>;
}

const categoryMap: CategoryMap = {
  "Food & Beverage": ["Restaurant", "Cafe", "Bakery"],
  "Health & Wellness": ["Hospital", "Clinic", "Gym", "Yoga Center"],
  Entertainment: ["Theater", "Stadium", "Museum", "Arena"],
  Services: ["Saloon", "Studio", "Petrol Pump", "Shop"],
  "Public Facilities": ["Toilet", "Park"],
  Business: ["Business", "Hotel", "Other"],
};

async function createPlaceForm(isLoggedIn: boolean, createSection: HTMLElement): Promise<void> {
  createSection.replaceChildren();

  if (!isLoggedIn) {
    Notify("You must be logged in to create a place.", {
      type: "warning",
      duration: 3000,
      dismissible: true,
    });
    navigate("/login");
    return;
  }

  const form = createElement("form", {
    id: "create-place-form",
    enctype: "multipart/form-data",
  }) as HTMLFormElement;

  // Main category
  const mainCategoryOptions: FormOption[] = [
    { value: "", label: "Select main category" },
    ...Object.keys(categoryMap).map((key) => ({ value: key, label: key })),
  ];

  form.appendChild(
    createFormGroup({
      label: "Place Type",
      type: "select",
      id: "main-category",
      required: true,
      options: mainCategoryOptions,
    })
  );

  // Sub category
  form.appendChild(
    createFormGroup({
      label: "Category",
      type: "select",
      id: "category",
      required: true,
      options: [{ value: "", label: "Select sub category" }],
    })
  );

  // Standard Form fields
  const fields: FieldConfig[] = [
    {
      label: "Place Name",
      type: "text",
      id: "place-name",
      placeholder: "Place Name",
      required: true,
    },
    {
      label: "Description",
      type: "textarea",
      id: "place-description",
      placeholder: "Description",
      required: true,
    },
    { label: "Address", type: "text", id: "place-address", placeholder: "Address", required: true },
    { label: "City", type: "text", id: "place-city" },
    { label: "Country", type: "text", id: "place-country", placeholder: "Country", required: true },
    {
      label: "Zip Code",
      type: "text",
      id: "place-zipcode",
      placeholder: "e.g. 560001",
      required: true,
      additionalProps: { inputmode: "numeric", pattern: "[0-9A-Za-z -]{3,12}" },
    },
    {
      label: "Capacity",
      type: "number",
      id: "capacity",
      placeholder: "Capacity",
      required: true,
      additionalProps: { min: 1, step: 1 },
    },
    {
      label: "Phone Number",
      type: "tel",
      id: "phone",
      placeholder: "Phone Number",
      additionalProps: { inputmode: "numeric", pattern: "[0-9]{7,15}", maxlength: 15 },
    },
  ];
  fields.forEach((field) => form.appendChild(createFormGroup(field)));

  const phoneInput = form.querySelector("#phone") as HTMLInputElement;
  phoneInput.addEventListener("input", () => {
    const numericValue = phoneInput.value.replace(/[^0-9]/g, "").slice(0, 15);
    if (phoneInput.value !== numericValue) phoneInput.value = numericValue;
  });

  // Tags Section
  const tagWrapper = createElement("div", { class: "form-group" }, [
    createElement("label", {}, ["Tags"]),
    createElement("div", { style: "display:flex; gap:8px;" }, [
      createElement("input", { type: "text", id: "tag-input", placeholder: "Add a tag" }),
      createElement("button", { type: "button", id: "add-tag-btn" }, ["Add"]),
    ]),
    createElement(
      "div",
      { id: "tag-list", style: "margin-top:8px; display:flex; flex-wrap:wrap; gap:6px;" },
      []
    ),
  ]);
  form.appendChild(tagWrapper);

  const tags: string[] = [];
  const tagInput = tagWrapper.querySelector("#tag-input") as HTMLInputElement;
  const tagList = tagWrapper.querySelector("#tag-list") as HTMLDivElement;

  function renderTags(): void {
    tagList.replaceChildren();
    tags.forEach((tag, index) => {
      const chip = createElement(
        "span",
        {
          style:
            "padding:4px 8px; background:var(--color-space); border-radius:var(--radius-sm); display:inline-flex; align-items:center; gap:4px;",
        },
        [
          tag,
          createElement(
            "button",
            {
              type: "button",
              style: "border:none; background:none; cursor:pointer; color:red;",
              onclick: () => {
                tags.splice(index, 1);
                renderTags();
              },
            },
            ["×"]
          ),
        ]
      );
      tagList.appendChild(chip);
    });
  }

  const addTag = (): void => {
    const val = tagInput.value.trim();
    if (val && !tags.includes(val)) {
      tags.push(val);
      tagInput.value = "";
      renderTags();
    }
  };

  const addTagBtn = tagWrapper.querySelector("#add-tag-btn") as HTMLButtonElement;
  addTagBtn.addEventListener("click", addTag);

  // Prevent Enter inside tag input from triggering form submit
  tagInput.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addTag();
    }
  });

  // Subcategory dynamic populator
  const mainCategorySelect = form.querySelector("#main-category") as HTMLSelectElement;
  mainCategorySelect.addEventListener("change", (e: Event) => {
    const target = e.target as HTMLSelectElement;
    const sub = form.querySelector("#category") as HTMLSelectElement;
    sub.replaceChildren(createElement("option", { value: "" }, ["Select sub category"]));

    const selected = categoryMap[target.value] || [];
    selected.forEach((subcat) => {
      const option = createElement("option", { value: subcat }, [subcat]);
      sub.appendChild(option);
    });
  });

  // Location Picker Section
  const locationWrapper = createElement("div", { class: "form-group place-location-group" }, [
    createElement("label", {}, ["Place Location", createElement("span", { class: "form-required" }, ["*"])]),
    createElement("div", { id: "place-location-map", class: "place-location-map", "aria-label": "Map for selecting the place location" }),
    createElement("div", { class: "place-location-actions" }, [
      createElement("button", { type: "button", id: "use-my-location-btn", class: "btn" }, ["Use my current location"]),
      createElement("span", { id: "place-location-status", class: "place-location-status" }, ["Click the map to drop a pin"]),
    ]),
    createElement("input", { type: "hidden", id: "place-latitude", name: "latitude", value: "" }),
    createElement("input", { type: "hidden", id: "place-longitude", name: "longitude", value: "" }),
  ]);
  form.appendChild(locationWrapper);

  const mapElement = locationWrapper.querySelector("#place-location-map") as HTMLDivElement;
  const latitudeInput = locationWrapper.querySelector("#place-latitude") as HTMLInputElement;
  const longitudeInput = locationWrapper.querySelector("#place-longitude") as HTMLInputElement;
  const locationStatus = locationWrapper.querySelector("#place-location-status") as HTMLSpanElement;
  const useLocationButton = locationWrapper.querySelector("#use-my-location-btn") as HTMLButtonElement;
  const cityInput = form.querySelector("#place-city") as HTMLInputElement;
  const countryInput = form.querySelector("#place-country") as HTMLInputElement;
  const zipInput = form.querySelector("#place-zipcode") as HTMLInputElement;

  let L: typeof Leaflet;
  try {
    L = await loadLeafletFromCdn();
  } catch (error) {
    locationStatus.textContent = "Map could not be loaded. Please check your internet connection.";
    console.error(error);
    return;
  }

  const map = L.map(mapElement, { scrollWheelZoom: true }).setView([20.5937, 78.9629], 5);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19,
  }).addTo(map);

  let selectedMarker: Leaflet.Marker | null = null;
  let reverseGeocodeRequest = 0;

  const reverseGeocode = async (latitude: number, longitude: number): Promise<void> => {
    const requestId = ++reverseGeocodeRequest;
    locationStatus.textContent = `Pin: ${latitude.toFixed(6)}, ${longitude.toFixed(6)} — finding address...`;

    try {
      const params = new URLSearchParams({
        lat: String(latitude),
        lon: String(longitude),
        format: "jsonv2",
        addressdetails: "1",
        zoom: "18",
      });
      const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`Reverse geocoding returned ${response.status}`);

      const result = await response.json() as { address?: Record<string, string> };
      if (requestId !== reverseGeocodeRequest) return;

      const address = result.address ?? {};
      const city = address.city || address.town || address.village || address.municipality || address.suburb || address.county;
      if (city) cityInput.value = city;
      if (address.country) countryInput.value = address.country;
      if (address.postcode) zipInput.value = address.postcode;
      locationStatus.textContent = `Pin: ${latitude.toFixed(6)}, ${longitude.toFixed(6)} — address details updated`;
    } catch (error) {
      if (requestId === reverseGeocodeRequest) {
        locationStatus.textContent = `Pin: ${latitude.toFixed(6)}, ${longitude.toFixed(6)} — address lookup unavailable`;
      }
      console.warn("Could not reverse geocode selected pin", error);
    }
  };

  const setSelectedLocation = (latitude: number, longitude: number): void => {
    latitudeInput.value = latitude.toFixed(7);
    longitudeInput.value = longitude.toFixed(7);
    locationStatus.textContent = `Pin: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
    void reverseGeocode(latitude, longitude);

    if (selectedMarker) {
      selectedMarker.setLatLng([latitude, longitude]);
    } else {
      selectedMarker = L.marker([latitude, longitude], {
        draggable: true,
        icon: L.divIcon({
          className: "place-location-pin",
          html: '<span aria-hidden="true">●</span>',
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        }),
      }).addTo(map);
      selectedMarker.on("dragend", () => {
        const position = selectedMarker?.getLatLng();
        if (position) setSelectedLocation(position.lat, position.lng);
      });
    }

    reverseGeocode(latitude, longitude);
  };

  map.on("click", (event: Leaflet.LeafletMouseEvent) => {
    setSelectedLocation(event.latlng.lat, event.latlng.lng);
  });

  useLocationButton.addEventListener("click", () => {
    if (!navigator.geolocation) {
      locationStatus.textContent = "Geolocation is not supported by this browser.";
      return;
    }

    useLocationButton.disabled = true;
    locationStatus.textContent = "Finding your location...";
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        map.setView([latitude, longitude], 16);
        setSelectedLocation(latitude, longitude);
        useLocationButton.disabled = false;
      },
      (error) => {
        locationStatus.textContent = error.code === error.PERMISSION_DENIED
          ? "Location permission was denied. Click the map instead."
          : "Could not determine your location. Click the map instead.";
        useLocationButton.disabled = false;
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });

  // Submit handler
  form.addEventListener("submit", async (e: SubmitEvent) => {
    e.preventDefault();

    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    if (!latitudeInput.value || !longitudeInput.value) {
      locationStatus.textContent = "Please click the map or use your current location to place a pin.";
      locationStatus.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const formData = new FormData();

    const fieldMap: Record<string, string> = {
      "place-name": "name",
      "place-address": "address",
      "place-description": "description",
      "place-city": "city",
      "place-country": "country",
      "place-zipcode": "zipCode",
      capacity: "capacity",
      phone: "phone",
      category: "category",
      latitude: "latitude",
      longitude: "longitude",
    };

    for (const [id, key] of Object.entries(fieldMap)) {
      const input = form.querySelector(`#${id}`) as
        | HTMLInputElement
        | HTMLTextAreaElement
        | HTMLSelectElement
        | null;
      if (!input) {
        continue;
      }

      formData.append(key, input.value.trim());
    }

    // Send array values consistently
    tags.forEach((tag) => formData.append("tags[]", tag));

    try {
      await createPlace(formData);
      Notify("Place created successfully!", { type: "success", duration: 3000 });
      navigate("/places");
    } catch (err) {
      Notify("Failed to create place. Try again.", { duration: 3000, type: "error" });
      console.error("Error creating place:", err);
    }
  });

  const submitButton = createElement("button", { type: "submit", class: "btn btn-primary" }, [
    "Create Place",
  ]);
  form.appendChild(submitButton);

  createSection.appendChild(createElement("h2", {}, ["Create Place"]));
  createSection.appendChild(form);

  window.requestAnimationFrame(() => map.invalidateSize());
}

export { createPlaceForm };
