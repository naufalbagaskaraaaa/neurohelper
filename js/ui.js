(() => {
  let activeModal = null;

  function getToastContainer() {
    let container = document.getElementById("uiToastContainer");
    if (!container) {
      container = document.createElement("div");
      container.id = "uiToastContainer";
      container.className = "toast-stack";
      document.body.appendChild(container);
    }
    return container;
  }

  window.showToast = (message, type = "success") => {
    const isError = type === "error";
    const toast = document.createElement("div");
    toast.className = `toast toast--${isError ? "error" : "success"}`;
    toast.setAttribute("role", isError ? "alert" : "status");

    const icon = document.createElement("span");
    icon.className = "toast__icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = isError
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="h-5 w-5" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16.5h.01"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="h-5 w-5" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

    const text = document.createElement("span");
    text.className = "toast__text";
    text.textContent = String(message);

    toast.append(icon, text);
    getToastContainer().appendChild(toast);

    window.setTimeout(() => {
      toast.classList.add("is-leaving");
      window.setTimeout(() => toast.remove(), 220);
    }, 3200);
  };

  function closeModal(modal) {
    if (!modal) return;
    document.removeEventListener("keydown", modal.onKeyDown);
    modal.overlay.remove();
    if (activeModal === modal) activeModal = null;
    if (
      modal.previousFocus instanceof HTMLElement &&
      modal.previousFocus.isConnected
    ) {
      modal.previousFocus.focus();
    }
  }

  function createModal(title, message, content) {
    if (activeModal) closeModal(activeModal);

    const previousFocus = document.activeElement;
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay && !modal.locked) closeModal(modal);
    });

    const dialog = document.createElement("div");
    dialog.className = "ui-dialog modal-enter";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "uiModalTitle");
    dialog.tabIndex = -1;

    const heading = document.createElement("h2");
    heading.id = "uiModalTitle";
    heading.className = "modal__title";
    heading.textContent = title;

    const body = document.createElement("div");
    body.className = "modal__body";
    body.appendChild(content);

    dialog.appendChild(heading);
    if (message) {
      const description = document.createElement("p");
      description.id = "uiModalDescription";
      description.className = "modal__sub";
      description.textContent = message;
      dialog.setAttribute("aria-describedby", description.id);
      dialog.appendChild(description);
    }
    dialog.appendChild(body);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    const modal = {
      overlay,
      previousFocus,
      locked: false,
      onKeyDown: null,
    };
    modal.onKeyDown = (event) => {
      if (event.key === "Escape") {
        if (!modal.locked) closeModal(modal);
        return;
      }

      if (event.key !== "Tab") return;
      const focusable = Array.from(
        dialog.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element instanceof HTMLElement && element.offsetParent);
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    activeModal = modal;
    document.addEventListener("keydown", modal.onKeyDown);

    return { modal, dialog, body };
  }

  window.showInfoModal = (title, message, buttonLabel = "Mengerti") => {
    const actions = document.createElement("div");
    actions.className = "modal__footer";

    const okButton = document.createElement("button");
    okButton.type = "button";
    okButton.className = "ui-button ui-button--primary";
    okButton.textContent = buttonLabel;

    actions.appendChild(okButton);
    const { modal } = createModal(title, message, actions);
    okButton.addEventListener("click", () => closeModal(modal));
    okButton.focus();
  };

  window.showConfirm = (title, message, onConfirm, options = {}) => {
    const actions = document.createElement("div");
    actions.className = "modal__footer";

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "ui-button ui-button--secondary";
    cancelButton.textContent = options.cancelLabel || "Batal";

    const confirmButton = document.createElement("button");
    confirmButton.type = "button";
    confirmButton.className = options.destructive
      ? "ui-button ui-button--danger"
      : "ui-button ui-button--primary";
    confirmButton.textContent = options.confirmLabel || "Ya, lanjutkan";

    actions.append(cancelButton, confirmButton);
    const { modal } = createModal(title, message, actions);
    cancelButton.addEventListener("click", () => closeModal(modal));
    confirmButton.addEventListener("click", () => {
      closeModal(modal);
      if (typeof onConfirm === "function") onConfirm();
    });
    confirmButton.focus();
  };

  window.showPrompt = (title, placeholder, onSubmit) => {
    const form = document.createElement("form");
    form.className = "stack";
    const label = document.createElement("label");
    label.className = "sr-only";
    label.htmlFor = "uiPromptInput";
    label.textContent = title;
    const input = document.createElement("input");
    input.id = "uiPromptInput";
    input.type = "text";
    input.autocomplete = "off";
    input.placeholder = placeholder;
    input.className = "field-control";

    const actions = document.createElement("div");
    actions.className = "modal__footer";

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "ui-button ui-button--secondary";
    cancelButton.textContent = "Batal";

    const submitButton = document.createElement("button");
    submitButton.type = "submit";
    submitButton.className = "ui-button ui-button--primary";
    submitButton.textContent = "Simpan";

    actions.append(cancelButton, submitButton);
    form.append(label, input, actions);
    const { modal } = createModal(title, "", form);
    cancelButton.addEventListener("click", () => closeModal(modal));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const value = input.value;
      closeModal(modal);
      if (typeof onSubmit === "function") onSubmit(value);
    });
    input.focus();
  };

  window.showFormModal = (title, fields, onSubmit, options = {}) => {
    const form = document.createElement("form");
    form.className = "stack";
    form.noValidate = true;

    const controls = new Map();
    let firstControl = null;

    fields.forEach((field) => {
      const wrapper = document.createElement("div");
      wrapper.className = "field";
      const id = `uiFormField_${field.name}`;

      const label = document.createElement("label");
      label.htmlFor = id;
      label.className = "field__label";
      label.textContent = field.label;
      wrapper.appendChild(label);

      let control;
      if (field.type === "textarea") {
        control = document.createElement("textarea");
        control.rows = field.rows || 3;
      } else if (field.type === "select") {
        control = document.createElement("select");
        (field.options || []).forEach((opt) => {
          const option = document.createElement("option");
          option.value = opt.value;
          option.textContent = opt.label;
          control.appendChild(option);
        });
      } else {
        control = document.createElement("input");
        control.type = field.type || "text";
      }

      control.id = id;
      control.name = field.name;
      control.autocomplete = "off";
      control.className = "field-control";
      if (field.placeholder) control.placeholder = field.placeholder;
      if (field.required) control.required = true;
      if (field.maxLength) control.maxLength = field.maxLength;
      if (field.value !== undefined && field.value !== null) {
        control.value = String(field.value);
      }

      if (!firstControl) firstControl = control;
      controls.set(field.name, { control, field });
      wrapper.appendChild(control);

      if (field.hint) {
        const hint = document.createElement("p");
        hint.className = "field__hint";
        hint.textContent = field.hint;
        wrapper.appendChild(hint);
      }

      form.appendChild(wrapper);
    });

    const errorBox = document.createElement("div");
    errorBox.className = "form-error hidden";
    errorBox.setAttribute("role", "alert");
    form.appendChild(errorBox);

    const actions = document.createElement("div");
    actions.className = "modal__footer";

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "ui-button ui-button--secondary";
    cancelButton.textContent = options.cancelLabel || "Batal";

    const submitButton = document.createElement("button");
    submitButton.type = "submit";
    submitButton.className = "ui-button ui-button--primary";
    submitButton.textContent = options.submitLabel || "Simpan";

    actions.append(cancelButton, submitButton);
    form.appendChild(actions);

    const { modal } = createModal(title, options.message || "", form);
    cancelButton.addEventListener("click", () => {
      if (!modal.locked) closeModal(modal);
    });

    const showFormError = (msg) => {
      errorBox.textContent = msg;
      errorBox.classList.remove("hidden");
    };

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      errorBox.classList.add("hidden");
      errorBox.textContent = "";

      const values = {};
      for (const [name, { control, field }] of controls.entries()) {
        const raw = control.value;
        const trimmed = typeof raw === "string" ? raw.trim() : raw;
        if (field.required && !trimmed) {
          showFormError(`${field.label} wajib diisi.`);
          control.focus();
          return;
        }
        if (field.maxLength && trimmed.length > field.maxLength) {
          showFormError(`${field.label} maksimal ${field.maxLength} karakter.`);
          control.focus();
          return;
        }
        values[name] = field.type === "datetime-local" || field.type === "date" ? raw : trimmed;
      }

      modal.locked = true;
      cancelButton.disabled = true;
      submitButton.disabled = true;
      const originalLabel = submitButton.textContent;
      submitButton.textContent = options.savingLabel || "Menyimpan…";

      try {
        const result = await onSubmit(values, showFormError);
        if (result !== false) {
          modal.locked = false;
          closeModal(modal);
          return;
        }
      } catch (err) {
        showFormError(err?.message || "Terjadi kesalahan saat menyimpan.");
      }

      modal.locked = false;
      cancelButton.disabled = false;
      submitButton.disabled = false;
      submitButton.textContent = originalLabel;
    });

    if (firstControl) firstControl.focus();
  };
})();
