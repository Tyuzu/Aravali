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

const LEAFLET_VERSION = "1.9.4";
const LEAFLET_JS_URL = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`;
const LEAFLET_CSS_URL = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`;

function ensureLeafletCss(): void {
  const existingLink = document.querySelector<HTMLLinkElement>('link[data-leaflet-cdn="true"]');
  if (existingLink) return;

  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = LEAFLET_CSS_URL;
  link.dataset.leafletCdn = "true";
  document.head.appendChild(link);
}

async function loadLeafletFromCdn(): Promise<typeof Leaflet> {
  ensureLeafletCss();

  if (window.L) return window.L;

  return await new Promise((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>('script[data-leaflet-cdn="true"]');
    const script = existingScript ?? document.createElement("script");

    if (!existingScript) {
      script.dataset.leafletCdn = "true";
      script.src = LEAFLET_JS_URL;
      script.crossOrigin = "";
      document.head.appendChild(script);
    }

    const onLoad = (): void => {
      cleanup();
      if (window.L) resolve(window.L);
      else reject(new Error("Leaflet failed to load from CDN"));
    };

    const onError = (): void => {
      cleanup();
      reject(new Error("Unable to load Leaflet CDN script"));
    };

    const cleanup = (): void => {
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onError);
    };

    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", onError, { once: true });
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

export const categoryMap: CategoryMap = {
  "Food & Beverage": [
    "Restaurant", "Cafe", "Bakery", "Fast Food", "Bar & Pub", "Street Food",
    "Sweet Shop", "Ice Cream Parlor", "Juice & Smoothie Bar", "Cloud Kitchen",
    "Food Court", "Brewery", "Tea House", "Catering Service", "Roastery",
  ],
  "Health & Wellness": [
    "Hospital", "Clinic", "Pharmacy", "Diagnostic Lab", "Dentist", "Gym",
    "Yoga Center", "Spa & Massage", "Physiotherapy", "Eye Care", "Veterinary Clinic",
    "Mental Health Clinic", "Blood Bank", "Rehabilitation Center", "Nutritionist",
  ],
  Entertainment: [
    "Theater", "Cinema", "Stadium", "Museum", "Arena", "Art Gallery",
    "Amusement Park", "Gaming Zone", "Bowling Alley", "Nightclub", "Event Venue",
    "Zoo", "Aquarium", "Escape Room", "Comedy Club", "Concert Hall",
  ],
  Services: [
    "Saloon", "Studio", "Petrol Pump", "Shop", "Bank", "ATM", "Repair Center",
    "Laundry & Dry Cleaning", "Car Wash", "Tailor", "Courier & Logistics",
    "Real Estate", "Legal Services", "Photography Studio", "Travel Agency",
    "Printing Press", "Locksmith", "Pest Control", "Moving & Packers", "Event Planner",
  ],
  "Public Facilities": [
    "Toilet", "Park", "Police Station", "Fire Station", "Post Office",
    "Community Center", "Government Office", "Parking Lot", "Water Fountain",
    "Playground", "Public Restroom", "Embassy / Consulate", "Courthouse", "Recycling Center",
  ],
  Business: [
    "Business", "Hotel", "Resort", "Coworking Space", "Corporate Office",
    "Warehouse", "Factory", "Conference Center", "Hostel", "PG / Paying Guest",
    "Motel", "Boutique Stay", "Consultancy", "Agency", "Other",
  ],
  Shopping: [
    "Shopping Mall", "Supermarket", "Grocery Store", "Clothing Store",
    "Electronics Store", "Hardware Store", "Bookstore", "Jewelry Store",
    "Furniture Store", "Optician", "Footwear Store", "Toy Store", "Sports Goods",
    "Pet Store", "Department Store", "Flea Market", "Duty-Free Shop",
  ],
  Education: [
    "School", "College", "University", "Coaching Center", "Library",
    "Play School", "Driving School", "Music Academy", "Dance Academy",
    "Vocational Institute", "Test Prep Center", "Coding Bootcamp", "Research Institute",
  ],
  Transport: [
    "Bus Stand", "Railway Station", "Metro Station", "Airport", "Taxi Stand",
    "Auto Stand", "EV Charging Station", "Bike Rental", "Ferry Terminal",
    "Helipad", "Truck Stop", "Toll Plaza", "Car Rental",
  ],
  "Religious & Spiritual": [
    "Temple", "Mosque", "Church", "Gurudwara", "Ashram",
    "Meditation Center", "Monastery", "Synagogue", "Shrine",
  ],
  "Sports & Recreation": [
    "Cricket Ground", "Football Turf", "Tennis Court", "Badminton Court",
    "Swimming Pool", "Golf Course", "Skatepark", "Climbing Gym",
    "Shooting Range", "Sports Club", "Camping Site",
  ],
  "Finance & Insurance": [
    "Insurance Agency", "Wealth Management", "Tax Consultancy",
    "Currency Exchange", "Loan & Microfinance", "Accounting Firm", "Pawn Shop",
  ],
  "Construction & Home": [
    "Architect", "Interior Designer", "Contractor", "Plumber",
    "Electrician", "Carpenter", "Building Materials", "Solar Installer", "Landscaping",
  ],
  "Agriculture & Rural": [
    "Farm", "Nursery & Garden Center", "Dairy Farm", "Grain Market (Mandi)",
    "Seed & Fertilizer Shop", "Cold Storage", "Poultry Farm", "Orchard",
  ],
  "Media & Tech": [
    "Data Center", "TV / Radio Station", "Internet Cafe", "IT Park",
    "Podcast Studio", "Game Studio", "Telecom Store",
  ],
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

  // Standard form fields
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
    { label: "City", type: "text", id: "place-city", placeholder: "City", required: true },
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

  const phoneInput = form.querySelector("#phone") as HTMLInputElement | null;
  phoneInput?.addEventListener("input", () => {
    const numericValue = phoneInput.value.replace(/[^0-9]/g, "").slice(0, 15);
    if (phoneInput.value !== numericValue) phoneInput.value = numericValue;
  });

  // Tags section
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
      sub.appendChild(createElement("option", { value: subcat }, [subcat]));
    });
  });

  // Location picker section
  const locationWrapper = createElement("div", { class: "form-group place-location-group" }, [
    createElement("label", {}, [
      "Place Location",
      createElement("span", { class: "form-required" }, ["*"]),
    ]),
    createElement("div", {
      id: "place-location-map",
      class: "place-location-map",
      "aria-label": "Map for selecting the place location",
    }),
    createElement("div", { class: "place-location-actions" }, [
      createElement("button", { type: "button", id: "use-my-location-btn", class: "btn" }, [
        "Use my current location",
      ]),
      createElement("span", { id: "place-location-status", class: "place-location-status" }, [
        "Click the map to drop a pin",
      ]),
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
  let reverseGeocodeTimer: ReturnType<typeof setTimeout> | null = null;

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

      const result = (await response.json()) as { address?: Record<string, string> };
      if (requestId !== reverseGeocodeRequest) return;

      const address = result.address ?? {};
      const city =
        address.city ||
        address.town ||
        address.village ||
        address.municipality ||
        address.suburb ||
        address.county;
      if (city && !cityInput.value.trim()) cityInput.value = city;
      if (address.country && !countryInput.value.trim()) countryInput.value = address.country;
      if (address.postcode && !zipInput.value.trim()) zipInput.value = address.postcode;

      locationStatus.textContent = `Pin: ${latitude.toFixed(6)}, ${longitude.toFixed(6)} — address details updated`;
    } catch (error) {
      if (requestId === reverseGeocodeRequest) {
        locationStatus.textContent = `Pin: ${latitude.toFixed(6)}, ${longitude.toFixed(6)} — address lookup unavailable`;
      }
      console.warn("Could not reverse geocode selected pin", error);
    }
  };

  const scheduleReverseGeocode = (latitude: number, longitude: number): void => {
    if (reverseGeocodeTimer) clearTimeout(reverseGeocodeTimer);
    reverseGeocodeTimer = setTimeout(() => {
      void reverseGeocode(latitude, longitude);
    }, 350);
  };

  const setSelectedLocation = (latitude: number, longitude: number): void => {
    const latStr = latitude.toFixed(7);
    const lngStr = longitude.toFixed(7);
    latitudeInput.value = latStr;
    longitudeInput.value = lngStr;
    locationStatus.textContent = `Pin: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;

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

    scheduleReverseGeocode(latitude, longitude);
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
        locationStatus.textContent =
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. Click the map instead."
            : "Could not determine your location. Click the map instead.";
        useLocationButton.disabled = false;
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });

  // Submit handler
  const submitButton = createElement("button", { type: "submit", class: "btn btn-primary" }, [
    "Create Place",
  ]) as HTMLButtonElement;

  form.addEventListener("submit", async (e: SubmitEvent) => {
    e.preventDefault();

    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    const lat = Number.parseFloat(latitudeInput.value);
    const lng = Number.parseFloat(longitudeInput.value);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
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
      "place-latitude": "latitude",
      "place-longitude": "longitude",
    };

    for (const [id, key] of Object.entries(fieldMap)) {
      const input = form.querySelector(`#${id}`) as
        | HTMLInputElement
        | HTMLTextAreaElement
        | HTMLSelectElement
        | null;
      if (!input) continue;

      const trimmed = input.value.trim();
      if (trimmed !== "") {
        formData.append(key, trimmed);
      }
    }

    // Explicit fallback guarantees coordinates are always present
    formData.set("latitude", lat.toFixed(7));
    formData.set("longitude", lng.toFixed(7));

    // Also include main category in case backend expects it
    if (mainCategorySelect.value.trim()) {
      formData.append("mainCategory", mainCategorySelect.value.trim());
    }

    tags.forEach((tag) => formData.append("tags[]", tag));

    submitButton.disabled = true;
    try {
      await createPlace(formData);
      Notify("Place created successfully!", { type: "success", duration: 3000 });
      navigate("/places");
    } catch (err) {
      Notify("Failed to create place. Try again.", { duration: 3000, type: "error" });
      console.error("Error creating place:", err);
    } finally {
      submitButton.disabled = false;
    }
  });

  form.appendChild(submitButton);

  createSection.appendChild(createElement("h2", {}, ["Create Place"]));
  createSection.appendChild(form);

  window.requestAnimationFrame(() => map.invalidateSize());
}

export { createPlaceForm };