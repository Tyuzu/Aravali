import { editRecipe } from "../../services/recipes/createOrEditRecipe.js";
import { fetchRecipeById } from "../../services/recipes/recipesAPI.js";
import Notify from "../../components/ui/Notify.js";

export async function EditRecipe(
  isLoggedIn: boolean,
  recipeidOrParams: string | number | Record<string, string | undefined>,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();

  if (!isLoggedIn) {
    Notify("Please log in to edit this recipe.", { type: "warning" });
    return;
  }

  const recipeId =
    typeof recipeidOrParams === "object" && recipeidOrParams !== null
      ? recipeidOrParams.id
      : String(recipeidOrParams);

  if (!recipeId) {
    Notify("Recipe not found.", { type: "error" });
    return;
  }

  try {
    const recipe = await fetchRecipeById(recipeId);
    editRecipe(contentContainer, recipe);
  } catch (error) {
    console.error("Failed to load recipe edit form:", error);
    Notify("Could not load the edit form.", { type: "error" });
  }
}
