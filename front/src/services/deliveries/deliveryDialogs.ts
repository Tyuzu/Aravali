export function requestDeliveryOTP(
  title = "Verify Handover OTP",
  label = "Enter the Handover Verification OTP"
): Promise<string | null> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "delivery-dialog";

    const heading = document.createElement("h2");
    heading.textContent = title;

    const form = document.createElement("form");
    form.method = "dialog";

    const fieldLabel = document.createElement("label");
    fieldLabel.htmlFor = "delivery-otp-input";

    const input = document.createElement("input");
    input.id = `delivery-otp-input-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    fieldLabel.htmlFor = input.id;
    input.name = "otp";
    input.type = "text";
    input.inputMode = "numeric";
    input.pattern = "[0-9]{6}";
    input.maxLength = 6;
    input.required = true;
    input.autocomplete = "one-time-code";

    const actions = document.createElement("div");
    actions.className = "delivery-dialog-actions";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "buttonx secondary";
    cancel.textContent = "Cancel";

    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "buttonx success";
    submit.textContent = "Verify";

    const closeAndResolve = (value: string | null) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };

    cancel.addEventListener("click", () => closeAndResolve(null));

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const otp = input.value.trim();
      closeAndResolve(otp);
    });

    fieldLabel.append(document.createTextNode(label));
    actions.append(cancel, submit);
    form.append(fieldLabel, input, actions);
    dialog.append(heading, form);
    document.body.append(dialog);

    if (typeof dialog.showModal === "function") {
      dialog.showModal();
      input.focus();
    } else {
      dialog.remove();
      resolve(null);
    }
  });
}

export function confirmDeliveryAction(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "delivery-dialog";

    const heading = document.createElement("h2");
    heading.textContent = message;

    const actions = document.createElement("div");
    actions.className = "delivery-dialog-actions";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "buttonx secondary";
    cancel.textContent = "Cancel";

    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.className = "buttonx danger";
    confirm.textContent = "Confirm";

    const closeAndResolve = (value: boolean) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };

    cancel.addEventListener("click", () => closeAndResolve(false));
    confirm.addEventListener("click", () => closeAndResolve(true));

    actions.append(cancel, confirm);
    dialog.append(heading, actions);
    document.body.append(dialog);

    if (typeof dialog.showModal === "function") {
      dialog.showModal();
      confirm.focus();
    } else {
      dialog.remove();
      resolve(false);
    }
  });
}
