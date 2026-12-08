import { setState, clearState, subscribe, getState } from "../../state/state.js";
import {
  validateInputs,
  isValidUsername,
  isValidEmail,
  isValidPassword,
} from "../../utils/utils.js";
import { fetchProfile } from "../profile/fetchProfile.js";
import Notify from "../../components/ui/Notify.js";
import { t } from "../../i18n/i18n.js";
import { registerUser, loginUser, logoutUser } from "./api.js";
import LoadingSpinner from "../../components/ui/LoadingSpinner.js";
import { navigate } from "../../routes/navigate.js";
import {
  extractJwtClaims,
  normalizePermissions,
  normalizeRoles,
  parseJwt,
  cancelScheduledRefresh,
  scheduleBackgroundRefresh,
} from "../../api/apiAuth.js";
import type {
  AuthResponseData,
  AuthUser,
  ExtractedAuthPayload,
  LoginPayload,
  RawUserRecord,
  SignupPayload,
} from "./types.js";

/* =========================================================
   REACTIVE ROLE STATE
========================================================= */

function updateAdminState(roles: unknown): void {
  const normalizedRoles = Array.isArray(roles) ? roles : typeof roles === "string" ? [roles] : [];
  const isAdmin = normalizedRoles.includes("admin");

  if (typeof document !== "undefined") {
    document.body.dataset.isAdmin = isAdmin ? "true" : "false";
  }
}

subscribe("roles", updateAdminState);
updateAdminState(getState("roles"));

/* =========================================================
   HELPERS
========================================================= */

function extractAuthPayload(
  response: AuthResponseData,
  fallbackUsername = ""
): ExtractedAuthPayload {
  const data = response?.data && typeof response.data === "object" ? response.data : response;
  const token = response?.token ?? response?.Token ?? data?.token ?? data?.Token;

  if (!token) {
    throw new Error("Invalid response format from server.");
  }

  const jwt = parseJwt(token);
  const claims = extractJwtClaims(token);
  const userId =
    response?.userid ?? response?.UserID ?? data?.userid ?? data?.UserID ?? claims.userId;
  const username = response?.username ?? data?.username ?? jwt?.username ?? fallbackUsername ?? "";
  const roles = normalizeRoles(
    response?.roles ?? response?.role ?? data?.roles ?? data?.role ?? claims.roles
  );
  const permissions = normalizePermissions(
    response?.permissions ?? data?.permissions ?? claims.permissions
  );

  const rawUser =
    response?.user && typeof response.user === "object"
      ? response.user
      : data?.user && typeof data.user === "object"
        ? data.user
        : null;

  const user: AuthUser = rawUser
    ? {
        ...rawUser,
        userid: String(
          rawUser.id ?? rawUser.userid ?? rawUser.userId ?? rawUser.userID ?? userId ?? ""
        ),
        username: String(rawUser.username ?? username),
      }
    : {
        userid: userId || undefined,
        username: username || "",
      };

  return {
    token,
    user,
    userId: userId || user.userid || null,
    username: user.username || username || "",
    roles,
    permissions,
    auth: {
      isAuthenticated: true,
      accessToken: token,
      user,
      roles,
      permissions,
      loading: false,
    },
  };
}

/* =========================================================
   SIGNUP
========================================================= */

export async function signup(payload: SignupPayload = {}): Promise<boolean> {
  const username = typeof payload.username === "string" ? payload.username.trim() : "";
  const email = typeof payload.email === "string" ? payload.email.trim() : "";
  const password = typeof payload.password === "string" ? payload.password : "";

  const errors = validateInputs([
    {
      value: username,
      validator: isValidUsername,
      message: t("auth.validation.username", {}, "Username must be between 3 and 20 characters."),
    },
    {
      value: email,
      validator: isValidEmail,
      message: t("auth.validation.email", {}, "Please enter a valid email."),
    },
    {
      value: password,
      validator: isValidPassword,
      message: t("auth.validation.password", {}, "Password must be at least 6 characters long."),
    },
  ]);

  const hasErrors = Array.isArray(errors)
    ? errors.length > 0
    : Boolean(errors && Object.keys(errors).length > 0);

  if (hasErrors) {
    const errorMessage = Array.isArray(errors) ? errors.join(", ") : String(errors);
    Notify(errorMessage, {
      type: "error",
      duration: 3000,
      dismissible: true,
    });
    return false;
  }

  const hideSpinner = LoadingSpinner();

  try {
    await registerUser(username, email, password);

    Notify(t("auth.signup.success", {}, "Signup successful! You can now log in."), {
      type: "success",
      duration: 3000,
      dismissible: true,
    });
    return true;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : typeof error === "string" ? error : "Signup failed.";
    Notify(message, {
      type: "error",
      duration: 3000,
      dismissible: true,
    });
    return false;
  } finally {
    if (typeof hideSpinner === "function") {
      hideSpinner();
    }
  }
}

/* =========================================================
   LOGIN
========================================================= */

export async function login(payload: LoginPayload = {}): Promise<boolean> {
  const username = typeof payload.username === "string" ? payload.username.trim() : "";
  const password = typeof payload.password === "string" ? payload.password : "";

  if (!username || !password) {
    Notify(t("auth.login.requiredFields", {}, "Username and password are required."), {
      type: "error",
      duration: 3000,
      dismissible: true,
    });
    return false;
  }

  const hideSpinner = LoadingSpinner();

  try {
    const response = (await loginUser(username, password)) as AuthResponseData;
    const authPayload = extractAuthPayload(response, username);

    setState(
      {
        token: authPayload.token,
        user: authPayload.user,
        userid: authPayload.userId,
        username: authPayload.username,
        roles: authPayload.roles,
        permissions: authPayload.permissions,
        auth: authPayload.auth,
      },
      { persist: true }
    );

    scheduleBackgroundRefresh();

    try {
      const profile = (await fetchProfile()) as RawUserRecord | null;
      if (profile) {
        setState({ userProfile: profile }, { persist: true });

        const profileRoles = normalizeRoles(profile.roles ?? profile.role);
        const profilePermissions = normalizePermissions(profile.permissions);

        if (profileRoles.length > 0) {
          setState({ roles: profileRoles }, { persist: true });
        }
        if (profilePermissions.length > 0) {
          setState({ permissions: profilePermissions }, { persist: true });
        }

        const currentUser = getState("user") as AuthUser | null;
        if (currentUser && typeof currentUser === "object") {
          setState(
            {
              user: {
                ...currentUser,
                ...profile,
                userid: currentUser.userid ?? (getState("userid") as string | null) ?? undefined,
                username:
                  (profile.username as string) ??
                  currentUser.username ??
                  (getState("username") as string),
              },
            },
            { persist: true }
          );
        }
      }
    } catch {
      Notify(
        t("auth.login.profileLoadIssue", {}, "Logged in, but profile details could not be loaded."),
        {
          type: "info",
          duration: 3000,
          dismissible: true,
        }
      );
    }
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Login failed.";
    Notify(message, {
      type: "error",
      duration: 3000,
      dismissible: true,
    });
    return false;
  } finally {
    if (typeof hideSpinner === "function") {
      hideSpinner();
    }
  }
}

/* =========================================================
   LOGOUT
========================================================= */

export async function logout(): Promise<void> {
  try {
    await logoutUser();
  } catch {
    // Logout must clear local authentication even if the server request fails.
  } finally {
    silentLogout(true);
  }
}

/* =========================================================
   LOCAL LOGOUT
========================================================= */

export function silentLogout(broadcast = true): void {
  cancelScheduledRefresh();
  clearState(true);

  if (broadcast && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("auth:logout", {
        detail: {
          broadcast: true,
        },
      })
    );
  }

  if (typeof sessionStorage !== "undefined") {
    try {
      sessionStorage.removeItem("redirectAfterLogin");
    } catch {
      // Ignore storage failures.
    }
  }

  if (typeof window !== "undefined") {
    queueMicrotask(async () => {
      try {
        await navigate("/login", { replace: true });
      } catch (error) {
        console.error("Logout navigation failed:", error);
      }
    });
  }
}

/* =========================================================
   AUTH UNAUTHORIZED EVENT
========================================================= */

if (typeof window !== "undefined") {
  window.addEventListener("auth:unauthorized", () => {
    silentLogout();
  });

  window.addEventListener("auth:remote-logout", () => {
    silentLogout();
  });
}
