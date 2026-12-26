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
  PostTypes,
  RenderPostEditorOptions,
  UploadContext,
  createBlockManager,
  createSelectGroup,
  createTextGroup,
} from "./postEditorTypesAndBlocks.js";

/* ---------------------- MAIN EDITOR ---------------------- */
async function renderPostEditor({
  isLoggedIn,
  postId,
  contentContainer,
  mode,
}: RenderPostEditorOptions): Promise<void> {
  if (!isLoggedIn) {
    contentContainer.replaceChildren(
      createElement("div", {}, [`You must be logged in to ${mode} a post.`])
    );
    return;
  }

  let existingPost: Post | null = null;

  if (mode === "edit" && postId) {
    try {
      const data = await fetchPostById(postId);
      existingPost = data?.post || null;
    } catch {
      contentContainer.replaceChildren(createElement("div", {}, ["Failed to load post."]));
      return;
    }
  }

  const normalizedType = (existingPost?.type || "standard").toLowerCase();

  const postTypeGroup = createSelectGroup({
    id: "postType",
    label: "Post Type",
    value: capitalize(normalizedType),
    options: Object.keys(PostTypes).map((t) => capitalize(t)),
    required: true,
  });

  const titleGroup = createTextGroup({
    id: "title",
    label: "Title",
    value: existingPost?.title || "",
    placeholder: "Enter post title",
    required: true,
  });

  const hashtagsGroup = createFormGroup({
    type: "text",
    id: "hashtags",
    name: "hashtags",
    label: "Hashtags",
    value: existingPost?.hashtags ? existingPost.hashtags.join(", ") : "",
    placeholder: "e.g. javascript, webdev, tips",
  });

  const categoryMap: Record<string, string[]> = {
    Blog: ["Tips", "Opinion", "News", "Updates"],
    Coding: ["JavaScript", "Go", "Python", "Rust"],
    Design: ["UI", "UX", "Branding"],
    Food: ["Recipes", "Reviews", "Guides"],
    Travel: ["Destinations", "Tips", "Stories"],
    Review: ["Product", "Place", "Event"],
    General: ["Misc"],
  };

  const categoryOptions = Object.keys(categoryMap);
  const defaultCategory = existingPost?.category || "General";

  const categoryGroup = createSelectGroup({
    id: "category",
    label: "Category",
    value: defaultCategory,
    options: categoryOptions,
    required: true,
  });

  const subcategoryGroup = createSelectGroup({
    id: "subcategory",
    label: "Subcategory",
    value: existingPost?.subcategory || categoryMap[defaultCategory]?.[0] || "Misc",
    options: categoryMap[defaultCategory] || [],
    required: true,
  });

  const categorySelect = categoryGroup.querySelector("select") as HTMLSelectElement | null;
  if (categorySelect) {
    categorySelect.addEventListener("change", (e: Event) => {
      const target = e.target as HTMLSelectElement;
      const selectedCat = target.value;
      const newSubs = categoryMap[selectedCat] || [];
      const subSelect = subcategoryGroup.querySelector("select") as HTMLSelectElement | null;

      if (subSelect) {
        subSelect.replaceChildren(
          ...newSubs.map((s) => createElement("option", { value: s }, [s]))
        );
        subSelect.value = newSubs[0] || "";
      }
    });
  }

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
    existingPost?.postid ||
    postId ||
    (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));

  const uploadCtx: UploadContext = {
    entityType: EntityType.BLOGPOST,
    entityId: assetEntityId,
  };

  const blockManager = createBlockManager(blocksContainer, blocksTextarea, uploadCtx);
  blockManager.setBlocks(
    Array.isArray(existingPost?.blocks) ? (existingPost.blocks as Block[]) : []
  );

  const addBlockButtons = createElement("div", { class: "block-buttons" });

  function renderAddBlockButtons(typeKey: string): void {
    addBlockButtons.replaceChildren();

    const typeCfg = PostTypes[typeKey] || PostTypes["standard"];
    if (!typeCfg?.availableBlocks) {
      return;
    }

    typeCfg.availableBlocks.forEach((bt: BlockType) => {
      const btn = Button({
        title: `Add ${capitalize(bt)} Block`,
        id: `add-${bt}`,
        classes: "buttonx",
        events: {
          click: () => blockManager.addBlock(bt),
        },
      });

      addBlockButtons.appendChild(btn);
    });
  }

  renderAddBlockButtons(normalizedType);

  const postTypeSelect = postTypeGroup.querySelector("select") as HTMLSelectElement | null;
  if (postTypeSelect) {
    postTypeSelect.addEventListener("change", (e: Event) => {
      const target = e.target as HTMLSelectElement;
      const selected = target.value.toLowerCase();
      renderAddBlockButtons(selected);
      renderExtraFields(selected);
    });
  }

  const extraFieldsContainer = createElement("div", { class: "extra-fields" });

  function collectCurrentExtraFieldValues(): Record<string, string> {
    const values: Record<string, string> = {};
    extraFieldsContainer
      .querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("[name]")
      .forEach((el) => {
        values[el.name] = el.value;
      });
    return values;
  }

  function renderExtraFields(typeKey: string): void {
    const currentValues = collectCurrentExtraFieldValues();
    extraFieldsContainer.replaceChildren();

    const cfg = PostTypes[typeKey] || PostTypes["standard"];
    if (!cfg?.fields) {
      return;
    }

    cfg.fields.forEach((f) => {
      const fieldValue =
        typeof existingPost?.[f.id] === "string"
          ? (existingPost[f.id] as string)
          : currentValues[f.id] || "";

      const grp = createFormGroup({
        type: f.type,
        id: f.id,
        name: f.id,
        label: f.label,
        value: fieldValue,
        options: f.options || [],
        placeholder: f.placeholder || "",
      });

      extraFieldsContainer.appendChild(grp);
    });
  }

  renderExtraFields(normalizedType);

  const submitBtn = Button({
    title: mode === "create" ? "Create" : "Update",
    id: "submit-post",
    classes: "buttonx",
    events: {
      click: async () => {
        const selectedType =
          (postTypeGroup.querySelector("select") as HTMLSelectElement)?.value || "";
        const typeKey = selectedType.toLowerCase();
        const cfg = PostTypes[typeKey] || PostTypes["standard"];
        if (!cfg?.fields) {
          return;
        }

        const title = (titleGroup.querySelector("input") as HTMLInputElement)?.value.trim() || "";
        const category =
          (categoryGroup.querySelector("select") as HTMLSelectElement)?.value.trim() || "";
        const subcategory =
          (subcategoryGroup.querySelector("select") as HTMLSelectElement)?.value.trim() || "";

        const formData = new FormData();
        formData.append("type", typeKey);
        formData.append("title", title);
        formData.append("category", category);
        formData.append("subcategory", subcategory);

        const rawTags =
          (hashtagsGroup.querySelector("input") as HTMLInputElement)?.value.trim() || "";
        if (rawTags) {
          rawTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
            .forEach((tag) => formData.append("hashtags", tag));
        }

        cfg.fields.forEach((f) => {
          const el = extraFieldsContainer.querySelector<HTMLInputElement | HTMLSelectElement>(
            `[name="${f.id}"]`
          );
          if (el && el.value.trim()) {
            formData.append(f.id, el.value.trim());
          }
        });

        formData.append("blocks", JSON.stringify(blockManager.getSanitizedBlocks(), null, 2));

        try {
          const res = await savePostRequest(formData, mode === "edit", postId);

          messageBox.replaceChildren(createElement("span", {}, ["Saved successfully"]));
          if (res?.postid) {
            navigate(`/post/${res.postid}`);
          }
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : "Unknown error";
          messageBox.replaceChildren(createElement("span", {}, ["Error: " + message]));
        }
      },
    },
  });

  const form = createElement("div", { class: "post-editor" }, [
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