import { createProfileActions } from "./createProfileActions.js";
import { createProfileInfo } from "./createProfileInfo.js";
import type { UserProfile } from "../profileGenHelpers.js";

export function createProfileDetails(
  profile: UserProfile,
  isLoggedIn: boolean,
  isOwnProfile: boolean = false
): HTMLDivElement {
  const profileDetails = document.createElement("div");
  profileDetails.className = "profile-details";

  const username = document.createElement("strong");
  username.className = "username";
  username.textContent = `@${profile.username}`;

  const name = document.createElement("p");
  name.className = "name";
  name.textContent = profile.name || "";

  const bio = document.createElement("p");
  bio.className = "bio";
  bio.textContent = profile.bio || "";

  const profileActions = createProfileActions(profile, isLoggedIn);
  const profileInfo = createProfileInfo(profile, isOwnProfile);

  profileDetails.append(
    profileActions,
    name,
    username,
    bio
  );

  // Check actual database field names
  const userName =
    typeof profile.name === "string"
      ? profile.name.trim()
      : "";

  const phoneNumber =
    typeof profile.phone_number === "string"
      ? profile.phone_number.trim()
      : "";

  const hasRequiredDetails =
    userName.length > 0 && phoneNumber.length > 0;

  // Show notice only when required details are missing
  if (isOwnProfile && !hasRequiredDetails) {
    const purchaseNotice = document.createElement("div");
    purchaseNotice.className = "purchase-notice";

    purchaseNotice.textContent =
      "Please add your full name and phone number to your profile before making a purchase.";

    profileDetails.append(purchaseNotice);
  }

  profileDetails.append(profileInfo);

  return profileDetails;
}