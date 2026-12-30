// baitoDisplay.ts

import { createElement } from "../../../components/createElement.js";
import { SRC_URL } from "../../../api/api";
import { deleteBaito, applyToBaito, fetchRelated, getBaito, getApplications } from "../api.js";
import { getState } from "../../../state/state";
import { navigate } from "../../../routes/navigate";
import { createOrEditBaito } from "../create/createOrEditBaito";
import Button from "../../../components/base/Button";
import { showApplicantsModal } from "../dash/BaitoDash";
import { displayReviews } from "../../reviews/displayReviews";
import Notify from "../../../components/ui/Notify";
import { meChat } from "../../mechat/plugnplay";
import { resolveImagePath, EntityType, PictureType } from "../../../utils/imagePaths";
import Imagex from "../../../components/base/Imagex";
import Bannerx from "../../../components/base/Bannerx";
import Datex from "../../../components/base/Datex";
import { reportEntity } from "../../reporting/reporting.js";
import { adspace } from "../../ads/newsda.js";
import Modal from "../../../components/ui/Modal.js";

// ---------------------------------
// INTERFACES & TYPES
// ---------------------------------

interface Employer {
  avatar?: string;
  name?: string;
  verified?: boolean;
  [key: string]: unknown;
}

interface Coords {
  lat: number;
  lng: number;
  [key: string]: unknown;
}

export interface Baito {
  baitoid: string | number;
  title?: string;
  banner?: string;
  ownerId?: string | number;
  employer?: Employer;
  wage?: string | number;
  lastdate?: string | number | Date;
  category?: string;
  subcategory?: string;
  workHours?: string;
  duration?: string;
  location?: string;
  phone?: string;
  email?: string;
  benefits?: string;
  createdAt?: string | number | Date;
  applicationcount?: number;
  applied?: boolean;
  appliedAt?: string | number | Date;
  submittedAt?: string | number | Date;
  tags?: string[];
  requirements?: string | string[];
  description?: string;
  coords?: Coords;
  status?: "open" | "closed" | string;
  [key: string]: unknown;
}

interface UserState {
  userid?: string | number | { id?: string | number; [key: string]: unknown };
  id?: string | number;
  [key: string]: unknown;
}

/** Open chat with employer */
async function startChatWithEmployer(
  employerId: string | number | undefined,
  baitoId: string | number,
  isLoggedIn: boolean,
  button: HTMLButtonElement
): Promise<void> {
  if (!isLoggedIn) {
    Notify("Please log in to chat with the employer.", {
      type: "warning",
      duration: 3000,
      dismissible: true,
    });
    return;
  }

  if (employerId === undefined || employerId === null || String(employerId).trim() === "") {
    Notify("Employer contact information is currently unavailable.", {
      type: "warning",
      duration: 3000,
      dismissible: true,
    });
    return;
  }

  const userState = getState("user") as UserState | null;
  const loggedInUser = userState?.userid ?? userState?.id;
  const normalizedLoggedInUser =
    typeof loggedInUser === "object" && loggedInUser !== null ? loggedInUser.id : loggedInUser;
  if (
    normalizedLoggedInUser !== undefined &&
    String(normalizedLoggedInUser) === String(employerId)
  ) {
    Notify("You cannot start a chat with yourself.", {
      type: "warning",
      duration: 3000,
      dismissible: true,
    });
    return;
  }

  const oldText = button.textContent || "💬 Chat with Employer";
  button.disabled = true;
  button.textContent = "Opening chat…";

  try {
    await meChat(employerId, "baito", baitoId);
  } catch (error) {
    console.error("Failed to open employer chat", error);
    Notify("Failed to open the employer chat. Please try again.", {
      type: "error",
      duration: 3000,
      dismissible: true,
    });
    button.disabled = false;
    button.textContent = oldText;
  }
}

/** Notify stubs */
function uploadResumeFeature(): void {
  Notify("Resume upload feature is under development.", {
    type: "info",
    duration: 3000,
    dismissible: true,
  });
}

/** Check bookmark status */
function isJobSaved(baitoId: string | number): boolean {
  try {
    const saved = JSON.parse(localStorage.getItem("savedJobs") || "[]") as (string | number)[];
    return saved.includes(baitoId);
  } catch {
    return false;
  }
}

/** Toggle job saved state */
function toggleSaveJob(baitoId: string | number, btnNode: HTMLButtonElement): void {
  try {
    let saved = JSON.parse(localStorage.getItem("savedJobs") || "[]") as (string | number)[];
    if (saved.includes(baitoId)) {
      saved = saved.filter((id) => id !== baitoId);
      localStorage.setItem("savedJobs", JSON.stringify(saved));
      btnNode.textContent = "⭐ Save Job";
      Notify("Removed from bookmarks.", { type: "info", duration: 3000, dismissible: true });
    } else {
      saved.push(baitoId);
      localStorage.setItem("savedJobs", JSON.stringify(saved));
      btnNode.textContent = "⭐ Saved";
      Notify("Saved to bookmarks!", { type: "success", duration: 3000, dismissible: true });
    }
  } catch {
    Notify("Failed to update bookmark status.", { type: "error" });
  }
}

/** Expandable description */
function renderExpandableDescription(text: string = ""): HTMLElement {
  const descP = createElement("p", { class: "baito-description" }) as HTMLElement;
  const isLong = text.length > 300;
  descP.textContent = isLong ? `${text.slice(0, 300)}…` : text;

  if (!isLong) {
    return descP;
  }

  const container = createElement("div", { class: "baito-description-container" }, [
    descP,
  ]) as HTMLElement;
  const btn = Button({
    title: "Show More",
    id: "toggle-desc",
    events: {
      click: () => {
        descP.textContent = text;
        btn.remove();
      },
    },
    classes: "buttonx btn-secondary btn-sm mt-1",
  }) as HTMLElement;

  container.appendChild(btn);
  return container;
}

/** Edit job wrapper */
function editBaito(baito: Baito, isLoggedIn: boolean, container: HTMLElement): void {
  const normalized = {
    ...baito,
    requirements: Array.isArray(baito.requirements)
      ? (baito.requirements as string[]).join("\n")
      : baito.requirements || "",
  } as Record<string, unknown>;
  createOrEditBaito({ isLoggedIn, contentContainer: container, baito: normalized, mode: "edit" });
}

/** Owner controls */
function renderOwnerControls(
  baito: Baito,
  container: HTMLElement,
  isLoggedIn: boolean
): HTMLElement {
  return createElement("div", { class: "baito-owner-controls button-group" }, [
    Button({
      title: "✏️ Edit Job",
      id: "baito-edit-btn",
      events: { click: () => editBaito(baito, isLoggedIn, container) },
      classes: "buttonx btn-secondary",
    }),
    Button({
      title: `📨 View Applicants (${baito.applicationcount || 0})`,
      id: "view-applicants-btn",
      events: { click: () => showApplicantsModal(baito) },
      classes: "buttonx btn-secondary",
    }),
    Button({
      title: "🗑 Delete Job",
      id: "delete-baito-btn",
      events: {
        click: async () => {
          if (!window.confirm("Delete this job listing permanently?")) {
            return;
          }
          try {
            await deleteBaito(baito.baitoid);
            Notify("✅ Listing deleted successfully", {
              type: "success",
              duration: 3000,
              dismissible: true,
            });
            navigate("/baitos");
          } catch {
            Notify("❌ Failed to delete listing.", {
              type: "error",
              duration: 3000,
              dismissible: true,
            });
          }
        },
      },
      classes: "buttonx btn-danger",
    }),
    Button({
      title: "💬 Messages",
      id: "chats-btn-baito",
      events: { click: () => navigate("/merechats") },
      classes: "buttonx btn-secondary",
    }),
  ]) as HTMLElement;
}

function hasValidDeadline(value: unknown): boolean {
  if (value === null || value === undefined || value === "") {
    return false;
  }
  const date = value instanceof Date ? value : new Date(String(value));
  return !Number.isNaN(date.getTime()) && date.getUTCFullYear() > 1;
}

function isBaitoExpired(baito: Baito): boolean {
  if (baito.status === "closed") {
    return true;
  }
  if (!hasValidDeadline(baito?.lastdate)) {
    return false;
  }
  const deadline =
    baito.lastdate instanceof Date ? baito.lastdate : new Date(baito.lastdate ?? Date.now());
  return deadline < new Date();
}

/** Applicant controls */
function renderApplicantControls(
  baito: Baito,
  baitoid: string | number,
  isOwner: boolean,
  container: HTMLElement,
  isLoggedIn: boolean
): HTMLElement {
  const expired = isBaitoExpired(baito);
  const bookmarked = isJobSaved(baitoid);
  const appliedAt = baito.appliedAt
    ? new Date(baito.appliedAt)
    : baito.submittedAt
      ? new Date(baito.submittedAt)
      : null;
  const elapsed =
    appliedAt && !Number.isNaN(appliedAt.getTime())
      ? Date.now() - appliedAt.getTime()
      : Number.POSITIVE_INFINITY;
  const withinCooldown = Boolean(
    baito.applied && appliedAt && elapsed >= 0 && elapsed < 24 * 60 * 60 * 1000
  );
  const applyDisabled = expired || withinCooldown;

  return createElement("div", { class: "baito-user-controls button-group" }, [
    Button({
      title: expired
        ? "⏳ Job Expired / Closed"
        : withinCooldown
          ? "✓ Applied — available in 24h"
          : "📩 Apply / Contact",
      id: "apply-btn",
      disabled: applyDisabled,
      events: {
        click: async (e: MouseEvent) => {
          if (expired) {
            Notify("This job is no longer accepting applications.", {
              type: "warning",
              duration: 3000,
              dismissible: true,
            });
            return;
          }
          if (!isLoggedIn) {
            Notify("Please log in to apply for this position.", {
              type: "warning",
              duration: 3000,
              dismissible: true,
            });
            return;
          }
          const btn = e.currentTarget as HTMLButtonElement;
          let pitchModal: ReturnType<typeof Modal<{ pitch: string }>>;
          const pitchInput = createElement("textarea", {
            id: "baito-pitch-input",
            class: "form-input",
            rows: "5",
            maxlength: "1000",
            placeholder: "Write a short intro or pitch to the employer...",
          }) as HTMLTextAreaElement;

          pitchModal = Modal<{ pitch: string }>({
            title: "Apply for this position",
            content: createElement("div", { class: "form-group" }, [
              createElement("label", { for: "baito-pitch-input" }, ["Your pitch"]),
              pitchInput,
            ]),
            size: "small",
            autofocusSelector: "#baito-pitch-input",
            returnDataOnClose: true,
            actions: () => {
              const footer = createElement("div", { class: "button-group" }) as HTMLDivElement;
              footer.append(
                Button({
                  title: "Cancel",
                  classes: "buttonx btn-secondary",
                  events: { click: () => pitchModal.close() },
                }),
                Button({
                  title: "Submit Application",
                  classes: "buttonx btn-primary",
                  events: {
                    click: async () => {
                      const pitch = pitchInput.value.trim();
                      if (!pitch) {
                        Notify("Please provide a short pitch message.", {
                          type: "warning",
                          duration: 3000,
                          dismissible: true,
                        });
                        pitchInput.focus();
                        return;
                      }

                      pitchModal.close({ pitch });
                      btn.disabled = true;
                      btn.textContent = "Applying…";

                      try {
                        const form = new FormData();
                        form.append("pitch", pitch);
                        const res = (await applyToBaito(baitoid, form)) as {
                          success?: boolean;
                          message?: string;
                        };
                        Notify(
                          res?.success
                            ? "✅ Application submitted!"
                            : res?.message || "Applied successfully",
                          {
                            type: "success",
                            duration: 3000,
                            dismissible: true,
                          }
                        );
                        btn.textContent = "✓ Applied — available in 24h";
                        btn.disabled = true;
                        baito.applied = true;
                        baito.appliedAt = new Date();
                      } catch {
                        Notify("❌ Failed to submit application.", {
                          type: "error",
                          duration: 3000,
                          dismissible: true,
                        });
                        btn.disabled = false;
                        btn.textContent = "📩 Apply / Contact";
                      }
                    },
                  },
                })
              );
              return footer;
            },
          });
        },
      },
      classes: `buttonx btn-primary${expired ? " disabled" : ""}`,
    }),

    Button({
      title: bookmarked ? "⭐ Saved" : "⭐ Save Job",
      id: "save-job-btn",
      events: {
        click: (e: MouseEvent) => {
          toggleSaveJob(baitoid, e.currentTarget as HTMLButtonElement);
        },
      },
      classes: "buttonx btn-bookmark",
    }),

    Button({
      title: "🚩 Report Listing",
      id: "report-btn",
      events: {
        click: () => {
          reportEntity(String(baitoid), "baito");
        },
      },
      classes: "buttonx btn-danger",
    }),

    Button({
      title: "💬 Chat with Employer",
      id: "chat-btn",
      events: {
        click: (event: MouseEvent) => {
          startChatWithEmployer(
            baito.ownerId,
            baitoid,
            isLoggedIn,
            event.currentTarget as HTMLButtonElement
          );
        },
      },
      classes: "buttonx btn-secondary",
    }),

    Button({
      title: "📎 Upload Resume",
      id: "upload-resume-btn",
      events: { click: uploadResumeFeature },
      classes: "buttonx btn-secondary",
    }),

    Button({
      title: "💬 Reviews",
      id: "leave-review-btn",
      events: { click: () => displayReviews(container, isOwner, isLoggedIn, "baito", baitoid) },
      classes: "buttonx btn-secondary",
    }),
  ]) as HTMLElement;
}

/** Fetch related jobs */
async function fetchSimilarJobs(category: string, excludeId: string | number): Promise<Baito[]> {
  try {
    const jobs = ((await fetchRelated(category, excludeId)) as Baito[]) || [];
    return jobs.filter((j) => String(j.baitoid) !== String(excludeId));
  } catch {
    console.warn("Failed to load similar jobs");
    return [];
  }
}

/** Employer info */
function createEmployerSection(employer: Employer | undefined): HTMLElement {
  const fallbackName = "Employer";
  const avatar = employer?.avatar
    ? Imagex({
        src: employer.avatar,
        alt: `${employer.name || fallbackName} Avatar`,
        classes: "employer-avatar",
      })
    : null;
  const name = createElement("span", { class: "employer-name" }, [employer?.name || fallbackName]);
  const verifiedBadge = employer?.verified
    ? createElement("span", { class: "verified-badge" }, ["✓ Verified"])
    : null;

  return createElement(
    "div",
    { class: "baito-employer", role: "group", "aria-label": "Employer" },
    [avatar, name, verifiedBadge].filter(Boolean) as (HTMLElement | string)[]
  );
}

/** Job meta info */
function createMetaSection(baito: Baito): HTMLElement {
  const wageText = isNaN(Number(baito.wage))
    ? baito.wage
    : `¥${Number(baito.wage).toLocaleString()}/hour`;
  const hasDeadline = hasValidDeadline(baito.lastdate);

  const metaLines = [
    baito.category && baito.subcategory
      ? `📂 ${baito.category} › ${baito.subcategory}`
      : baito.category
        ? `📂 ${baito.category}`
        : null,
    baito.wage ? `💴 Wage: ${wageText}` : null,
    baito.workHours ? `⏰ Hours: ${baito.workHours}` : null,
    baito.duration ? `🗓️ Duration: ${baito.duration}` : null,
    baito.location ? `📍 Location: ${baito.location}` : null,
    baito.phone ? `📞 Contact: ${baito.phone}` : null,
    baito.email ? `✉️ Email: ${baito.email}` : null,
    hasDeadline ? `⏳ Apply by: ${Datex(baito.lastdate, true)}` : null,
    typeof baito.applicationcount === "number"
      ? `👥 Applications: ${baito.applicationcount}`
      : null,
    baito.createdAt ? `📅 Posted: ${Datex(baito.createdAt, true)}` : null,
  ].filter(Boolean) as string[];

  return createElement(
    "div",
    { class: "baito-meta" },
    metaLines.map((line) => createElement("p", { class: "meta-item" }, [line]))
  ) as HTMLElement;
}

/** Tags section */
function createTagsSection(tags: string[] | undefined): HTMLElement | null {
  if (!Array.isArray(tags) || !tags.length) {
    return null;
  }
  return createElement(
    "div",
    { class: "baito-tags" },
    tags.map((tag) => createElement("span", { class: "baito-tag" }, [`#${tag.trim()}`]))
  ) as HTMLElement;
}

/** Requirements section */
function createRequirementsSection(
  requirements: string | string[] | undefined
): HTMLElement | null {
  if (!requirements || (Array.isArray(requirements) && !requirements.length)) {
    return null;
  }
  const reqs = (Array.isArray(requirements) ? requirements : requirements.split(/\r?\n/))
    .map((requirement) => requirement.trim())
    .filter(Boolean);
  if (!reqs.length) {
    return null;
  }
  return createElement("div", { class: "baito-reqs" }, [
    createElement("strong", { class: "reqs-title" }, ["📌 Requirements"]),
    createElement(
      "ul",
      { class: "reqs-list" },
      reqs.map((r) => createElement("li", {}, [r]))
    ),
  ]) as HTMLElement;
}

/** Benefits section */
function createBenefitsSection(benefits: string | undefined): HTMLElement | null {
  const items = benefits
    ?.split(/\r?\n|,\s*/)
    .map((benefit) => benefit.trim())
    .filter(Boolean);
  if (!items?.length) {
    return null;
  }
  return createElement("div", { class: "baito-benefits" }, [
    createElement("strong", { class: "benefits-title" }, ["🎁 Benefits"]),
    createElement("ul", { class: "benefits-list" }, items.map((item) => createElement("li", {}, [item]))),
  ]) as HTMLElement;
}

/** Banner section */
function createBaitoBannerSection(baito: Baito, isCreator: boolean): HTMLElement {
  return Bannerx({
    isCreator: isCreator,
    bannerkey: baito.banner,
    banneraltkey: `Banner for ${baito.title || "Baito"}`,
    bannerentitytype: EntityType.BAITO,
    stateentitykey: "baito",
    bannerentityid: baito.baitoid,
  });
}

/** Similar jobs section */
async function getSimilarJobsElement(
  category: string,
  excludeId: string | number
): Promise<HTMLElement | null> {
  const similarJobs = await fetchSimilarJobs(category, excludeId);
  if (!similarJobs.length) {
    return null;
  }

  const details = createElement("details", { class: "baito-related-details" }, [
    createElement("summary", {}, ["🔎 Similar Jobs"]),
  ]) as HTMLElement;
  const gridButton = createElement(
    "button",
    {
      type: "button",
      class: "baito-view-toggle-btn is-active",
      "aria-pressed": "true",
      title: "Grid view",
    },
    ["⊞ Grid"]
  ) as HTMLButtonElement;
  const listButton = createElement(
    "button",
    {
      type: "button",
      class: "baito-view-toggle-btn",
      "aria-pressed": "false",
      title: "List view",
    },
    ["☰ List"]
  ) as HTMLButtonElement;
  const cards = createElement("div", { class: "baito-related-list grid", "data-view": "grid" });
  const applyView = (view: "grid" | "list") => {
    cards.classList.toggle("grid", view === "grid");
    cards.classList.toggle("list", view === "list");
    cards.dataset.view = view;
    gridButton.classList.toggle("is-active", view === "grid");
    listButton.classList.toggle("is-active", view === "list");
    gridButton.setAttribute("aria-pressed", String(view === "grid"));
    listButton.setAttribute("aria-pressed", String(view === "list"));
  };
  gridButton.addEventListener("click", () => applyView("grid"));
  listButton.addEventListener("click", () => applyView("list"));
  details.append(
    createElement("div", { class: "baito-similar-toolbar" }, [
      createElement("div", { class: "baito-view-toggle", role: "group", "aria-label": "Layout view" }, [
        gridButton,
        listButton,
      ]),
    ]),
    cards
  );

  similarJobs.slice(0, 4).forEach((job) => {
    const wageText = isNaN(Number(job.wage))
      ? job.wage
      : `¥${Number(job.wage).toLocaleString()}/hour`;
    const bannerSrc = job.banner
      ? resolveImagePath(EntityType.BAITO, PictureType.BANNER, job.banner)
      : `${SRC_URL}/images/placeholder-banner.png`;

    const card = createElement("div", { class: "baito-related-card card" }, [
      Imagex({ src: bannerSrc, alt: job.title || "Job Banner", classes: "related-card-banner" }),
      createElement(
        "div",
        { class: "related-card-content" },
        [
          createElement("h4", { class: "related-card-title" }, [job.title || "Untitled"]),
          job.location
            ? createElement("p", { class: "related-card-location" }, [`📍 ${job.location}`])
            : null,
          job.wage ? createElement("p", { class: "related-card-wage" }, [`💴 ${wageText}`]) : null,
          Button({
            title: "View",
            events: { click: () => navigate(`/baito/${job.baitoid}`) },
            classes: "buttonx btn-primary btn-sm related-card-btn",
          }),
        ].filter(Boolean) as HTMLElement[]
      ),
    ]);

    cards.appendChild(card);
  });

  return details;
}

/** Main display function */
export async function displayBaito(
  isLoggedIn: boolean,
  baitoid: string | number,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();

  const loading = createElement(
    "p",
    { class: "baito-loading", role: "status", "aria-live": "polite" },
    ["Loading job details…"]
  );
  contentContainer.appendChild(loading);

  try {
    let baito: Baito | null = null;
    try {
      baito = (await getBaito(baitoid)) as Baito | null;
    } catch (apiError) {
      try {
        const response = await fetch(
          `/api/v1/baitos/baito/${encodeURIComponent(String(baitoid))}`,
          { credentials: "include" }
        );
        if (response.ok) {
          baito = (await response.json()) as Baito;
        }
      } catch {
        console.warn("Fallback baito fetch failed", apiError);
      }
    }

    if (!baito) {
      throw new Error("Baito not found");
    }

    if (isLoggedIn && !baito.applied) {
      try {
        const applications = (await getApplications()) as Array<{
          jobId?: string | number;
          baitoid?: string | number;
          submittedAt?: string | number | Date;
        }>;
        const existing = applications.find(
          (application) => String(application.jobId ?? application.baitoid) === String(baitoid)
        );
        if (existing) {
          baito.applied = true;
          baito.appliedAt = existing.submittedAt;
        }
      } catch (applicationError) {
        console.warn("Failed to load application state", applicationError);
      }
    }

    loading.remove();

    const userState = getState("user") as UserState | null;
    const loggedInUser = userState?.userid ?? userState?.id;
    const isOwner =
      loggedInUser !== undefined &&
      ((typeof loggedInUser === "object" &&
        loggedInUser !== null &&
        loggedInUser.id === baito.ownerId) ||
        String(loggedInUser) === String(baito.ownerId));

    const section = createElement("div", { class: "baito-detail-wrapper" }) as HTMLElement;

    section.appendChild(
      adspace("inbody", "baitos", {
        layout: "horizontal",
        width: 728,
        height: 90,
        refreshInterval: 45000,
      })
    );

    section.appendChild(
      createElement("h2", { class: "baito-title" }, [baito.title || "Untitled Job"])
    );
    section.appendChild(createBaitoBannerSection(baito, isOwner));

    const employerSection = createEmployerSection(baito.employer);
    if (Object.keys(baito.employer || {}).length) {
      section.appendChild(
        createElement("div", { class: "baito-employer-section" }, [employerSection])
      );
    }

    section.appendChild(createMetaSection(baito));

    const tagsSection = createTagsSection(baito.tags);
    if (tagsSection) {
      section.appendChild(createElement("div", { class: "baito-tags-section" }, [tagsSection]));
    }

    const benefitsSection = createBenefitsSection(baito.benefits);
    if (benefitsSection) {
      section.appendChild(createElement("div", { class: "baito-benefits-section" }, [benefitsSection]));
    }

    const requirementsSection = createRequirementsSection(baito.requirements);
    if (requirementsSection) {
      section.appendChild(
        createElement("div", { class: "baito-reqs-section" }, [requirementsSection])
      );
    }

    const descriptionSection = createElement("div", { class: "baito-description-section" }, [
      createElement("h3", { class: "section-title" }, ["Job Description"]),
      renderExpandableDescription(baito.description),
    ]);

    section.appendChild(descriptionSection);

    const isExpired = isBaitoExpired(baito);
    const applicantControls = renderApplicantControls(baito, baitoid, isOwner, section, isLoggedIn);
    const ownerControls = renderOwnerControls(baito, section, isLoggedIn);

    if (isOwner) {
      section.appendChild(ownerControls);
    } else {
      section.appendChild(applicantControls);
    }

    const similarJobsElement = await getSimilarJobsElement(baito.category || "", baito.baitoid);
    if (similarJobsElement) {
      section.appendChild(
        createElement("div", { class: "baito-similar-jobs-section" }, [
          createElement("h3", { class: "section-title" }, ["Similar Jobs"]),
          similarJobsElement,
        ])
      );
    }

    contentContainer.appendChild(section);
  } catch (error) {
    contentContainer.replaceChildren();
    console.error("Failed to display baito", error);
    contentContainer.appendChild(
      createElement("p", { class: "error-message" }, [
        "Failed to load job details. Please try again later.",
      ])
    );
  }
}
