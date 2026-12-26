import { createElement } from "../../components/createElement.js";
import { fetchPostById, savePostRequest } from "./postsAPI.js";
import { createFormGroup } from "../../components/form/createFormGroupEnhanced.js";
import Button from "../../components/base/Button.js";
import { capitalize } from "../profile/profileHelpers.js";
import { EntityType } from "../../utils/imagePaths.js";
import { navigate } from "../../routes/navigate.js";
import {
  Block,
  BlockType,
  Post,
  PostTypeId,
  PostTypes,
  RenderPostEditorOptions,
  UploadContext,
  createBlockManager,
  createSelectGroup,
  createTextGroup,
} from "./postEditorTypesAndBlocks.js";

/* ---------------------- CONSTANTS & HELPERS ---------------------- */
const CATEGORY_MAP: Record<string, string[]> = {
  Blog: ["Tips", "Opinion", "News", "Updates"],
  Coding: ["JavaScript", "Go", "Python", "Rust"],
  Design: ["UI", "UX", "Branding"],
  Food: ["Recipes", "Reviews", "Guides"],
  Travel: ["Destinations", "Tips", "Stories"],
  Review: ["Product", "Place", "Event"],
  General: ["Misc"],
};

const CATEGORY_OPTIONS = Object.keys(CATEGORY_MAP);

function resolvePostTypeId(raw?: string): PostTypeId {
  const key = (raw || "standard").toLowerCase() as PostTypeId;
  return key in PostTypes ? key : "standard";
}

function parseHashtags(raw: string): string[] {
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const cleaned = part.trim().replace(/^#+/, "").toLowerCase();
    if (cleaned) seen.add(cleaned);
  }
  return Array.from(seen);
}

function setStatusMessage(
  box: HTMLElement,
  text: string,
  kind: "info" | "success" | "error"
): void {
  box.className = `message-box message-${kind}`;
  box.setAttribute("role", kind === "error" ? "alert" : "status");
  box.replaceChildren(createElement("span", {}, [text]));
}

function getControl<T extends HTMLElement>(root: HTMLElement, selector: string): T | null {
  return root.querySelector<T>(selector);
}

/* ---------------------- MAIN EDITOR ---------------------- */
async function renderPostEditor({
  isLoggedIn,
  postId,
  contentContainer,
  mode,
}: RenderPostEditorOptions): Promise<void> {
  if (!isLoggedIn) {
    contentContainer.replaceChildren(
      createElement("div", { class: "editor-notice" }, [
        `You must be logged in to ${mode} a post.`,
      ])
    );
    return;
  }

  if (mode === "edit" && (postId === undefined || postId === null || String(postId).trim() === "")) {
    contentContainer.replaceChildren(
      createElement("div", { class: "editor-error", role: "alert" }, [
        "Missing post ID for editing.",
      ])
    );
    return;
  }

  let existingPost: Post | null = null;

  if (mode === "edit" && postId !== undefined) {
    contentContainer.replaceChildren(
      createElement("div", { class: "editor-loading" }, ["Loading post..."])
    );
    try {
      const data = await fetchPostById(postId);
      existingPost = data?.post ?? null;
      if (!existingPost) {
        contentContainer.replaceChildren(
          createElement("div", { class: "editor-error", role: "alert" }, ["Post not found."])
        );
        return;
      }
    } catch {
      contentContainer.replaceChildren(
        createElement("div", { class: "editor-error", role: "alert" }, ["Failed to load post."])
      );
      return;
    }
  }

  const initialType = resolvePostTypeId(existingPost?.type);
  const initialCategory =
    existingPost?.category && existingPost.category in CATEGORY_MAP
      ? existingPost.category
      : "General";
  const initialSubcategories = CATEGORY_MAP[initialCategory] ?? ["Misc"];
  const initialSubcategory =
    existingPost?.subcategory && initialSubcategories.includes(existingPost.subcategory)
      ? existingPost.subcategory
      : initialSubcategories[0];

  const postTypeGroup = createSelectGroup({
    id: "postType",
    label: "Post Type",
    value: capitalize(initialType),
    options: (Object.keys(PostTypes) as PostTypeId[]).map(capitalize),
    required: true,
  });

  const titleGroup = createTextGroup({
    id: "title",
    label: "Title",
    value: existingPost?.title ?? "",
    placeholder: "Enter post title",
    required: true,
  });

  const hashtagsGroup = createFormGroup({
    type: "text",
    id: "hashtags",
    name: "hashtags",
    label: "Hashtags",
    value: Array.isArray(existingPost?.hashtags) ? existingPost.hashtags.join(", ") : "",
    placeholder: "e.g. javascript, webdev, tips",
  });

  const categoryGroup = createSelectGroup({
    id: "category",
    label: "Category",
    value: initialCategory,
    options: CATEGORY_OPTIONS,
    required: true,
  });

  const subcategoryGroup = createSelectGroup({
    id: "subcategory",
    label: "Subcategory",
    value: initialSubcategory,
    options: initialSubcategories,
    required: true,
  });

  const categorySelect = getControl<HTMLSelectElement>(categoryGroup, "select");
  const subcategorySelect = getControl<HTMLSelectElement>(subcategoryGroup, "select");

  categorySelect?.addEventListener("change", () => {
    const nextSubs = CATEGORY_MAP[categorySelect.value] ?? ["Misc"];
    if (!subcategorySelect) return;

    subcategorySelect.replaceChildren(
      ...nextSubs.map((sub) => createElement("option", { value: sub }, [sub]))
    );
    subcategorySelect.value = nextSubs[0] ?? "";
  });

  const messageBox = createElement("div", { id: "message-box" });
  const blocksContainer = createElement("div", { class: "blocks-container" });
  const blocksTextarea = createFormGroup({
    type: "textarea",
    id: "blocks",
    label: "Blocks",
    value: "",
  });
  blocksTextarea.style.display = "none";

  const assetEntityId =
    existingPost?.postid ??
    postId ??
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : String(Date.now()));

  const uploadCtx: UploadContext = {
    entityType: EntityType.BLOGPOST,
    entityId: assetEntityId,
  };

  const blockManager = createBlockManager(blocksContainer, blocksTextarea, uploadCtx);
  blockManager.setBlocks(
    Array.isArray(existingPost?.blocks) ? (existingPost.blocks as Block[]) : []
  );

  const addBlockButtons = createElement("div", { class: "block-buttons" });
  const extraFieldsContainer = createElement("div", { class: "extra-fields" });

  function renderAddBlockButtons(typeId: PostTypeId): void {
    const typeCfg = PostTypes[typeId];
    const buttons = typeCfg.availableBlocks.map((blockType: BlockType) =>
      Button({
        title: `Add ${capitalize(blockType)} Block`,
        id: `add-${blockType}`,
        classes: "buttonx",
        events: { click: () => blockManager.addBlock(blockType) },
      })
    );
    addBlockButtons.replaceChildren(...buttons);
  }

  function collectExtraFieldValues(): Record<string, string> {
    const values: Record<string, string> = {};
    extraFieldsContainer
      .querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("[name]")
      .forEach((el) => {
        values[el.name] = el.value;
      });
    return values;
  }

  function renderExtraFields(typeId: PostTypeId): void {
    const draftValues = collectExtraFieldValues();
    const cfg = PostTypes[typeId];

    const groups = cfg.fields.map((field) => {
      const existingVal =
        typeof existingPost?.[field.id] === "string"
          ? (existingPost[field.id] as string)
          : undefined;
      const value = draftValues[field.id] ?? existingVal ?? "";
      const options = field.type === "select" ? field.options : [];

      return createFormGroup({
        type: field.type,
        id: field.id,
        name: field.id,
        label: field.label,
        value,
        options,
        placeholder: field.placeholder ?? "",
      });
    });

    extraFieldsContainer.replaceChildren(...groups);
  }

  renderAddBlockButtons(initialType);
  renderExtraFields(initialType);

  const postTypeSelect = getControl<HTMLSelectElement>(postTypeGroup, "select");
  postTypeSelect?.addEventListener("change", () => {
    const nextType = resolvePostTypeId(postTypeSelect.value);
    renderAddBlockButtons(nextType);
    renderExtraFields(nextType);
  });

  let isSubmitting = false;

  const submitBtn = Button({
    title: mode === "create" ? "Create" : "Update",
    id: "submit-post",
    classes: "buttonx",
    events: {
      click: async () => {
        if (isSubmitting) return;

        const typeId = resolvePostTypeId(postTypeSelect?.value);
        const cfg = PostTypes[typeId];
        const title = getControl<HTMLInputElement>(titleGroup, "input")?.value.trim() ?? "";
        const category = categorySelect?.value.trim() ?? "";
        const subcategory = subcategorySelect?.value.trim() ?? "";

        if (!title) {
          setStatusMessage(messageBox, "Title is required.", "error");
          getControl<HTMLInputElement>(titleGroup, "input")?.focus();
          return;
        }

        const formData = new FormData();
        formData.append("type", typeId);
        formData.append("title", title);
        formData.append("category", category);
        formData.append("subcategory", subcategory);

        const rawTags = getControl<HTMLInputElement>(hashtagsGroup, "input")?.value ?? "";
        for (const tag of parseHashtags(rawTags)) {
          formData.append("hashtags", tag);
        }

        for (const field of cfg.fields) {
          const control = extraFieldsContainer.querySelector<
            HTMLInputElement | HTMLSelectElement
          >(`[name="${field.id}"]`);
          const val = control?.value.trim();
          if (val) formData.append(field.id, val);
        }

        const sanitizedBlocks = blockManager.getSanitizedBlocks();
        formData.append("blocks", JSON.stringify(sanitizedBlocks));

        isSubmitting = true;
        setStatusMessage(
          messageBox,
          mode === "create" ? "Creating post..." : "Updating post...",
          "info"
        );

        try {
          const res = await savePostRequest(formData, mode === "edit", postId);
          setStatusMessage(messageBox, "Saved successfully.", "success");
          if (res?.postid) {
            navigate(`/post/${res.postid}`);
          }
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : "Unknown error";
          setStatusMessage(messageBox, `Error: ${message}`, "error");
        } finally {
          isSubmitting = false;
        }
      },
    },
  });

  const form = createElement("form", { class: "post-editor", novalidate: "true" }, [
    postTypeGroup,
    titleGroup,
    hashtagsGroup,
    categoryGroup,
    subcategoryGroup,
    extraFieldsContainer,
    blocksContainer,
    addBlockButtons,
    blocksTextarea,
    submitBtn,
    messageBox,
  ]);

  form.addEventListener("submit", (e) => e.preventDefault());

  contentContainer.replaceChildren(
    createElement("div", { class: "create-section" }, [
      createElement("h2", {}, [`${capitalize(mode)} Post`]),
      form,
    ])
  );
}

/* ---------------------- PUBLIC API ---------------------- */
export async function createPost(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  return renderPostEditor({ isLoggedIn, contentContainer, mode: "create" });
}

export async function editPost(
  isLoggedIn: boolean,
  postId: string | number,
  contentContainer: HTMLElement
): Promise<void> {
  return renderPostEditor({ isLoggedIn, postId, contentContainer, mode: "edit" });
}

export { renderPostEditor };