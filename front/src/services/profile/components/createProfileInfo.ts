import { formatDate } from "../profileHelpers.js";
import type { UserProfile } from "../profileGenHelpers.js";
import Modal from "../../../components/ui/Modal.js";
import { requestVerificationOTP, verifyEmailOTP } from "../../auth/authAPI.js";

export interface InfoItem {
  label: string;
  value: string | Node;
}

export function createProfileInfo(
  profile: UserProfile,
  isOwnProfile: boolean = false
): HTMLDivElement {
  const profileInfo = document.createElement("div");
  profileInfo.className = "profile-info";

  const lastLoginRaw = profile.last_login;
  const lastLoginStr =
    lastLoginRaw instanceof Date
      ? lastLoginRaw.toISOString()
      : (lastLoginRaw as string | undefined);
  const lastLoginValue = formatDate(lastLoginStr) || "Never logged in";

  const statusText = document.createElement("span");
  statusText.className = "verification-status-value";
  statusText.textContent = profile.is_verified ? "Verified" : "Not Verified";

  const infoItems: InfoItem[] = [
    { label: "Last Login", value: lastLoginValue },
    { label: "Verification Status", value: statusText },
  ];

  infoItems.forEach(({ label, value }) => {
    const infoItem = document.createElement("div");
    infoItem.className = "info-item";

    const strongLabel = document.createElement("strong");
    strongLabel.textContent = `${label}:`;
    infoItem.appendChild(strongLabel);

    if (value instanceof Node) {
      infoItem.appendChild(document.createTextNode(" "));
      infoItem.appendChild(value);
    } else {
      infoItem.appendChild(document.createTextNode(` ${value}`));
    }

    profileInfo.appendChild(infoItem);
  });

  if (isOwnProfile && !profile.is_verified) {
    const verifyButton = document.createElement("button");
    verifyButton.type = "button";
    verifyButton.className = "buttonx primary verification-button";
    verifyButton.textContent = "Verify Email";

    verifyButton.addEventListener("click", () => {
      const email = typeof profile.email === "string" ? profile.email.trim() : "";
      if (!email) {
        window.alert("A verified email address is required.");
        return;
      }

      const wrapper = document.createElement("div");
      wrapper.className = "verification-otp-form";

      const status = document.createElement("p");
      status.className = "verification-otp-status";
      status.textContent = `We will send a code to ${email}.`;

      const otpInput = document.createElement("input");
      otpInput.type = "text";
      otpInput.inputMode = "numeric";
      otpInput.maxLength = 6;
      otpInput.autocomplete = "one-time-code";
      otpInput.placeholder = "Enter 6-digit OTP";
      otpInput.className = "form-input";

      const sendButton = document.createElement("button");
      sendButton.type = "button";
      sendButton.className = "buttonx primary";
      sendButton.textContent = "Send OTP";

      const submitButton = document.createElement("button");
      submitButton.type = "button";
      submitButton.className = "buttonx success";
      submitButton.textContent = "Verify";

      wrapper.append(status, otpInput, sendButton, submitButton);

      const modal = Modal({
        title: "Verify Email",
        content: wrapper,
        size: "small",
      });

      sendButton.addEventListener("click", async () => {
        sendButton.disabled = true;
        status.textContent = "Sending OTP...";
        try {
          await requestVerificationOTP(email);
          status.textContent = "OTP sent. Check your email.";
          otpInput.focus();
        } catch (error) {
          status.textContent = error instanceof Error ? error.message : "Could not send OTP.";
        } finally {
          sendButton.disabled = false;
        }
      });

      submitButton.addEventListener("click", async () => {
        const otp = otpInput.value.trim();
        if (!/^\d{6}$/.test(otp)) {
          status.textContent = "Enter the 6-digit OTP.";
          otpInput.focus();
          return;
        }

        submitButton.disabled = true;
        status.textContent = "Verifying...";
        try {
          await verifyEmailOTP(email, otp);
          profile.is_verified = true;
          profile.email_verified = true;
          statusText.textContent = "Verified";
          verifyButton.remove();
          status.textContent = "Email verified successfully.";
          modal.close();
          window.setTimeout(() => window.location.reload(), 250);
        } catch (error) {
          status.textContent = error instanceof Error ? error.message : "Verification failed.";
          submitButton.disabled = false;
        }
      });
    });

    profileInfo.appendChild(verifyButton);
  }

  return profileInfo;
}
