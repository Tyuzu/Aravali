import { createElement } from "../../../../components/createElement";
import { createCropAbout, updateCropAbout } from "./cropAbout.api";
import { splitLines } from "./cropAbout.helpers";
import type { CropAbout } from "./cropAbout.types";

export function displayCropForm(
    container: HTMLElement,
    crop: CropAbout | null = null
): void {
    container.textContent = "";

    const form = createElement(
        "form",
        { class: "crop-form" }
    ) as HTMLFormElement;

    const fields: Array<[string, string, string, boolean]> = [
        ["id", "text", "Crop ID", Boolean(crop)],
        ["commonName", "text", "Common Name", false],
        ["scientificName", "text", "Scientific Name", false],
        ["image", "text", "Image URL", false],
        ["imageAlt", "text", "Image Alt", false]
    ];

    for (const [name, type, placeholder, disabled] of fields) {
        form.appendChild(createElement("input", {
            name,
            type,
            placeholder,
            value: String((crop as unknown as Record<string, unknown> | null)?.[name] ?? ""),
            disabled
        }));
    }

    const textareas: Array<[string, string, string]> = [
        ["description", "Description", crop?.description || ""],
        ["plantingHarvesting", "Planting & Harvesting", crop?.plantingHarvesting || ""],
        ["usage", "Usage", crop?.usage || ""],
        ["careTips", "One tip per line", (crop?.careTips || []).join("\n")],
        ["varieties", "One variety per line", (crop?.varieties || []).join("\n")],
        ["funFacts", "One fact per line", (crop?.funFacts || []).join("\n")]
    ];

    for (const [name, placeholder, value] of textareas) {
        const textarea = createElement("textarea", { name, placeholder });
        textarea.value = value;
        form.appendChild(textarea);
    }

    form.appendChild(createElement("button", { type: "submit" }, [crop ? "Update" : "Create"]));

    form.addEventListener("submit", async (e: SubmitEvent): Promise<void> => {
        e.preventDefault();

        const formData = new FormData(form);

        const payload: CropAbout = {
            id: String(formData.get("id") ?? ""),
            commonName: String(formData.get("commonName") ?? ""),
            scientificName: String(formData.get("scientificName") ?? ""),
            image: String(formData.get("image") ?? ""),
            imageAlt: String(formData.get("imageAlt") ?? ""),
            description: String(formData.get("description") ?? ""),
            plantingHarvesting: String(formData.get("plantingHarvesting") ?? ""),
            usage: String(formData.get("usage") ?? ""),
            nutritionalValues: crop?.nutritionalValues || [],
            growingConditions: crop?.growingConditions || {
                soil: "",
                sunlight: "",
                water: "",
                temperature: ""
            },
            careTips: splitLines(formData.get("careTips")),
            varieties: splitLines(formData.get("varieties")),
            funFacts: splitLines(formData.get("funFacts"))
        };

        try {
            if (crop) {
                await updateCropAbout(crop.id, payload);
            } else {
                await createCropAbout(payload);
            }

            alert("Saved");
        } catch {
            alert("Failed");
        }
    });

    container.appendChild(form);
}