import "../../../css/inistyles/docs.css";
import { createElement } from "../../components/createElement.js";
import { Accordion, AccordionSection } from "../../components/ui/Accordion.js";
import { createTabs } from "../../components/ui/createTabs.js";
import type { TabItem } from "../../components/ui/createTabs.js";

type RouteContainer = HTMLElement;

interface Milestone {
  year: string;
  title: string;
  description: string;
}

interface CoreValue {
  title: string;
  description: string;
}

function createTextSection(title: string, text: string, className?: string): HTMLElement {
  return createElement("section", { class: className || "about-section" }, [
    createElement("h2", {}, title),
    createElement("p", {}, text),
  ]);
}

function createHistorySection(): HTMLElement {
  const milestones: Milestone[] = [
    {
      year: "2023",
      title: "Foundation & Core Architecture",
      description:
        "Started with a simple goal: build fast, dependency-free web applications using native browser APIs and modular TypeScript.",
    },
    {
      year: "2024",
      title: "Public Launch & UI Component Suite",
      description:
        "Released our first public version alongside an accessible, lightweight UI toolkit designed for zero-overhead rendering.",
    },
    {
      year: "2025",
      title: "Performance & Routing Overhaul",
      description:
        "Introduced lazy-rendered tab views, route-persisted state management, and offline-first caching across all user workflows.",
    },
    {
      year: "2026",
      title: "Platform Expansion",
      description:
        "Scaling into a unified ecosystem with real-time collaboration tools and deeper developer customization.",
    },
  ];

  const timelineList = createElement(
    "div",
    { class: "about-history-timeline" },
    milestones.map(({ year, title, description }) =>
      createElement("article", { class: "history-milestone" }, [
        createElement("span", { class: "milestone-year" }, year),
        createElement("h3", {}, title),
        createElement("p", {}, description),
      ])
    )
  );

  return createElement("section", { class: "about-section about-history" }, [
    createElement("h2", {}, "Our History"),
    createElement(
      "p",
      {},
      "From an experimental vanilla TypeScript framework to a full-featured web platform, here is how we evolved."
    ),
    timelineList,
  ]);
}

function createFeaturesSection(): HTMLElement {
  const liveFeatures: AccordionSection[] = [
    {
      title: "What is Lazy-Rendered Tab Navigation?",
      open: true,
      content:
        "Our tab system delays DOM instantiation for inactive panels until you actually click them. Combined with route state persistence, switching views is instantaneous and preserves your exact position across reloads.",
    },
    {
      title: "How does Zero-Dependency DOM Rendering work?",
      content:
        "Instead of heavy virtual DOM diffing, our createElement engine maps attributes, datasets, and event listeners directly onto native HTML elements—keeping bundle sizes small and frame rates locked at 60fps.",
    },
    {
      title: "Is the interface accessible via keyboard and screen readers?",
      content:
        "Yes. Every interactive component implements WAI-ARIA roles, roving tabindex management, and full arrow-key, Home, and End navigation out of the box.",
    },
  ];

  const sunsetFeatures: AccordionSection[] = [
    {
      title: "Why was Legacy Hash-Only Routing retired?",
      open: true,
      content:
        "Early versions relied exclusively on URL hash fragments for view switching. This was replaced by our unified route-state persistence layer to support clean URLs and deeper state restoration.",
    },
    {
      title: "What happened to Synchronous Layout Re-renders?",
      content:
        "Global full-container redraws were deprecated in favor of scoped, microtask-queued lazy updates so background components never block user input.",
    },
    {
      title: "Are v1 Inline Theme Overrides still supported?",
      content:
        "Hardcoded inline style overrides have been put into maintenance mode. All visual styling now flows through modular CSS stylesheets for cleaner separation of concerns.",
    },
  ];

  const upcomingFeatures: AccordionSection[] = [
    {
      title: "When is Multi-User Real-Time Sync arriving?",
      open: true,
      content:
        "Currently in active prototyping. Soon, route states and workspace containers will synchronize seamlessly across multiple active sessions without manual refreshes.",
    },
    {
      title: "Will there be a Visual Theme & Token Customizer?",
      content:
        "Yes—we are building a live CSS custom-property editor that lets you preview and export custom color palettes, spacing scales, and typography directly inside the app.",
    },
    {
      title: "What are Plugin & Custom Widget Hooks?",
      content:
        "Planned for late 2026, lifecycle hooks will allow third-party scripts to register custom tabs, accordions, and route middleware safely.",
    },
  ];

  const featureTabs: TabItem[] = [
    {
      id: "features-live",
      title: "Live & Active",
      render: (container) => {
        container.appendChild(Accordion(liveFeatures));
      },
    },
    {
      id: "features-dormant",
      title: "Archived & Dormant",
      render: (container) => {
        container.appendChild(Accordion(sunsetFeatures));
      },
    },
    {
      id: "features-roadmap",
      title: "Upcoming Roadmap",
      render: (container) => {
        container.appendChild(Accordion(upcomingFeatures));
      },
    },
  ];

  const tabsNode = createTabs(featureTabs, "about-features-tabs", "features-live");

  return createElement("section", { class: "about-section about-features" }, [
    createElement("h2", {}, "Platform Features & Capabilities"),
    createElement(
      "p",
      {},
      "Explore what powers the platform today, what we have retired along the way, and what is coming next."
    ),
    tabsNode,
  ]);
}

function createValuesSection(): HTMLElement {
  const values: CoreValue[] = [
    {
      title: "Simplicity Over Bloat",
      description:
        "Every abstraction must earn its keep. If a native web standard solves the problem cleanly, we use it.",
    },
    {
      title: "Accessibility by Default",
      description:
        "Keyboard navigation, semantic HTML, and screen-reader support are built into the foundation—never bolted on later.",
    },
    {
      title: "Predictable Performance",
      description:
        "Fast initial loads and responsive interactions regardless of device hardware or network conditions.",
    },
  ];

  return createElement("section", { class: "about-section about-values" }, [
    createElement("h2", {}, "Core Engineering Principles"),
    createElement(
      "div",
      { class: "values-grid" },
      values.map(({ title, description }) =>
        createElement("div", { class: "value-card" }, [
          createElement("h3", {}, title),
          createElement("p", {}, description),
        ])
      )
    ),
  ]);
}

export async function AboutWebsite(concon: RouteContainer): Promise<void> {
  const pageWrapper = createElement("div", { class: "about-page" }, [
    createElement("header", { class: "about-hero" }, [
      createElement("h1", {}, "About Us"),
      createElement(
        "p",
        { class: "about-lead" },
        "We build reliable, high-speed web applications engineered for clarity, accessibility, and longevity."
      ),
    ]),

    createTextSection(
      "Our Mission",
      "To deliver efficient digital experiences without unnecessary framework overhead—putting speed, maintainability, and the end user first.",
      "about-section about-mission"
    ),

    createHistorySection(),

    createFeaturesSection(),

    createValuesSection(),

    createTextSection(
      "Get in Touch",
      "Have feedback on a feature or want to collaborate on what we build next? Reach out through our community channels or open an issue in our repository.",
      "about-section about-contact"
    ),
  ]);

  concon.append(pageWrapper);
}
