import { getState, subscribe } from "../../state/state.js";
import { createElement } from "../../components/createElement.js";
import { navigate } from "../../routes/navigate.js";
import { login, signup } from "../auth/authService.js";
import { fetchWeather } from "../crops/api.js";

/* ---------------------------------- */
/* Utils */
/* ---------------------------------- */

export const formatDate = (date: Date = new Date()): string =>
  date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

const safeGetLocal = (key: string, fallback: boolean = false): boolean => {
  try {
    const val = localStorage.getItem(key);
    return val === null ? fallback : val === "true";
  } catch {
    // Storage may be unavailable in private or restricted browser contexts.
    return fallback;
  }
};

const safeSetLocal = (key: string, value: boolean): void => {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Storage may be unavailable in private or restricted browser contexts.
  }
};

/* ---------------------------------- */
/* Weather Widget */
/* ---------------------------------- */

export interface WeatherWidgetOptions {
  temperature?: string;
  location?: string;
  icon?: string;
}

export function createWeatherInfoWidget({
  temperature = "Loading...",
  location = "Getting location...",
  icon = "📍",
}: WeatherWidgetOptions = {}): HTMLElement {
  const section = createElement("section", { class: "info-widget" }, [
    createElement("div", { class: "weather" }, [`${icon} ${temperature}`]),
    createElement("div", { class: "location" }, [location]),
    createElement("div", { class: "date" }, [formatDate()]),
  ]);

  const updateWidget = (weather: { airTemp: number; location: string; icon?: string }): void => {
    section.replaceChildren(
      createElement("div", { class: "weather" }, [
        `${weather.icon || "🌤️"} ${weather.airTemp.toFixed(1)}°C`,
      ]),
      createElement("div", { class: "location" }, [weather.location]),
      createElement("div", { class: "date" }, [formatDate()])
    );
  };

  if (!navigator.geolocation) {
    section.replaceChildren(
      createElement("div", { class: "weather" }, ["🌤️ Weather unavailable"]),
      createElement("div", { class: "location" }, ["Location access unavailable"]),
      createElement("div", { class: "date" }, [formatDate()])
    );
    return section;
  }

  navigator.geolocation.getCurrentPosition(
    (position: GeolocationPosition): void => {
      fetchWeather<{ airTemp: number; location: string; icon?: string }>(
        position.coords.latitude,
        position.coords.longitude
      )
        .then(updateWidget)
        .catch(() => {
          section.replaceChildren(
            createElement("div", { class: "weather" }, ["Weather unavailable"]),
            createElement("div", { class: "location" }, ["Could not load local weather"]),
            createElement("div", { class: "date" }, [formatDate()])
          );
        });
    },
    (): void => {
      section.replaceChildren(
        createElement("div", { class: "weather" }, ["Weather unavailable"]),
        createElement("div", { class: "location" }, [
          "Allow location access to show local weather",
        ]),
        createElement("div", { class: "date" }, [formatDate()])
      );
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 15 * 60 * 1000 }
  );

  return section;
}

/* ---------------------------------- */
/* Search */
/* ---------------------------------- */

export function createSearchBar(): HTMLElement {
  return createElement("section", { class: "search-bar" }, [
    createElement("input", {
      class: "search-input",
      type: "search",
      placeholder: "Search places, events, artists...",
      "aria-label": "Search",
      name: "search",
      autocomplete: "off",
    }),
  ]);
}

export interface InputFieldOptions {
  type?: string;
  id?: string;
  placeholder?: string;
  autocomplete?: string;
  required?: boolean;
}

export function inputField({
  type = "text",
  id,
  placeholder,
  autocomplete,
  required = true,
}: InputFieldOptions): HTMLElement {
  return createElement("input", {
    type,
    id,
    placeholder,
    required,
    ...(autocomplete && { autocomplete }),
  });
}

/* ---------------------------------- */
/* Navigation */
/* ---------------------------------- */

export function createNavWrapper(): HTMLElement {
  const NAV_ITEMS: [string, string, string][] = [
    ["📍", "Places", "/places"],
    ["🌾", "Grocery", "/grocery"],
    ["🎫", "Events", "/events"],
    ["💼", "Baito", "/baitos"],
    ["🧑‍💼", "Hire", "/hire"],
    ["📢", "Social", "/social"],
    ["📝", "Posts", "/posts"],
    ["🛍️", "Shop", "/products"],
    ["🍳", "Recipes", "/recipes"],
    ["🧭", "Itinerary", "/itinerary"],
    ["🎨", "Artists", "/artists"],
  ];

  const MAX_VISIBLE = 6;

  const createNavIcon = ([emoji, label, href]: [string, string, string]) => {
    const el = createElement(
      "div",
      {
        class: "nav-icon",
        role: "button",
        tabIndex: 0,
        "aria-label": label,
      },
      [createElement("span", {}, [emoji]), createElement("span", {}, [label])]
    );

    const activate = () => navigate(href);

    el.addEventListener("click", activate);
    el.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        activate();
      }
    });

    return el;
  };

  const collapsedGrid = createElement("div", { class: "nav-grid" });
  const expandedGrid = createElement("div", { class: "nav-grid expanded-nav" });

  NAV_ITEMS.forEach((item, i) => {
    const icon = createNavIcon(item);
    (i < MAX_VISIBLE ? collapsedGrid : expandedGrid).appendChild(icon);
  });

  let isExpanded = safeGetLocal("navExpanded", false);
  expandedGrid.classList.toggle("is-visible", isExpanded);

  const toggleBtn = createElement(
    "button",
    {
      class: "toggle-nav",
      "aria-expanded": String(isExpanded),
      type: "button",
    },
    [isExpanded ? "Less" : "More"]
  );

  toggleBtn.addEventListener("click", () => {
    isExpanded = !isExpanded;
    expandedGrid.classList.toggle("is-visible", isExpanded);
    toggleBtn.textContent = isExpanded ? "Less" : "More";
    toggleBtn.setAttribute("aria-expanded", String(isExpanded));
    safeSetLocal("navExpanded", isExpanded);
  });

  return createElement("section", { class: "navbox", role: "navigation" }, [
    collapsedGrid,
    expandedGrid,
    toggleBtn,
  ]);
}

/* ---------------------------------- */
/* Auth Forms (Optimized Rendering) */
/* ---------------------------------- */

export function createAuthForms(): HTMLElement {
  const wrapper = createElement("div", { class: "auth-forms-wrapper" });

  interface FormConfig {
    id: string;
    title: string;
    fields: HTMLElement[];
    handler: (e: Event) => void;
  }

  const buildForm = ({ id, title, fields, handler }: FormConfig) => {
    const form = createElement("form", { id, class: "create-section auth-form" }, [
      createElement("h3", {}, [title]),
      ...fields,
      createElement("button", { type: "submit" }, [title]),
    ]);

    form.addEventListener("submit", handler);
    return form;
  };

  const renderLoggedIn = (username?: string) =>
    createElement("div", { class: "logged-info" }, ["You are logged in as ", username || "user"]);

  const renderForms = () =>
    createElement("div", { class: "auth-forms" }, [
      buildForm({
        id: "login-form",
        title: "Login",
        handler: async (event: Event) => {
          event.preventDefault();
          const form = event.currentTarget as HTMLFormElement;
          const username = (form.querySelector("#login-username") as HTMLInputElement).value.trim();
          const password = (form.querySelector("#login-password") as HTMLInputElement).value;
          const submitButton = form.querySelector('button[type="submit"]') as HTMLButtonElement;

          submitButton.disabled = true;
          try {
            await login({ username, password });
          } finally {
            submitButton.disabled = false;
          }
        },
        fields: [
          inputField({
            type: "text",
            id: "login-username",
            placeholder: "Username",
            autocomplete: "username",
          }),
          inputField({
            type: "password",
            id: "login-password",
            placeholder: "Password",
            autocomplete: "current-password",
          }),
        ],
      }),
      buildForm({
        id: "signup-form",
        title: "Signup",
        handler: async (event: Event) => {
          event.preventDefault();
          const form = event.currentTarget as HTMLFormElement;
          const email = (form.querySelector("#signup-email") as HTMLInputElement).value.trim();
          const username = (form.querySelector("#signup-username") as HTMLInputElement).value.trim();
          const password = (form.querySelector("#signup-password") as HTMLInputElement).value;
          const submitButton = form.querySelector('button[type="submit"]') as HTMLButtonElement;

          submitButton.disabled = true;
          try {
            await signup({ email, username, password });
          } finally {
            submitButton.disabled = false;
          }
        },
        fields: [
          inputField({
            type: "email",
            id: "signup-email",
            placeholder: "Email",
            autocomplete: "email",
          }),
          inputField({
            type: "text",
            id: "signup-username",
            placeholder: "Username",
            autocomplete: "username",
          }),
          inputField({
            type: "password",
            id: "signup-password",
            placeholder: "Password",
            autocomplete: "new-password",
          }),
        ],
      }),
    ]);

  function render(): void {
    const token = getState("token");
    const username = getState("username");

    wrapper.replaceChildren(token ? renderLoggedIn(username) : renderForms());
  }

  // Only subscribe once
  subscribe("token", render);

  render();
  return wrapper;
}
