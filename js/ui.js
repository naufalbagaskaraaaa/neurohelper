(() => {
  let activeModal = null;

  function getToastContainer() {
    let container = document.getElementById("uiToastContainer");
    if (!container) {
      container = document.createElement("div");
      container.id = "uiToastContainer";
      container.className =
        "fixed bottom-5 right-5 z-[120] flex w-[min(24rem,calc(100vw-2.5rem))] flex-col gap-3 pointer-events-none";
      document.body.appendChild(container);
    }
    return container;
  }

  window.showToast = (message, type = "success") => {
    const isError = type === "error";
    const toast = document.createElement("div");
    toast.className = `pointer-events-auto flex items-start gap-3 rounded-xl border p-4 text-sm font-medium shadow-xl transition duration-300 opacity-0 translate-y-2 ${
      isError
        ? "border-red-200 bg-white text-red-700"
        : "border-green-200 bg-white text-green-700"
    }`;
    toast.setAttribute("role", isError ? "alert" : "status");

    const icon = document.createElement("span");
    icon.className = "text-base font-bold";
    icon.textContent = isError ? "!" : "✓";

    const text = document.createElement("span");
    text.className = "whitespace-pre-line";
    text.textContent = String(message);

    toast.append(icon, text);
    getToastContainer().appendChild(toast);
    requestAnimationFrame(() => {
      toast.classList.remove("opacity-0", "translate-y-2");
    });

    window.setTimeout(() => {
      toast.classList.add("opacity-0", "translate-y-2");
      window.setTimeout(() => toast.remove(), 300);
    }, 3000);
  };

  function closeModal(modal) {
    document.removeEventListener("keydown", modal.onKeyDown);
    modal.overlay.remove();
    if (activeModal === modal) activeModal = null;
    if (modal.previousFocus instanceof HTMLElement && modal.previousFocus.isConnected) {
      modal.previousFocus.focus();
    }
  }

  function createModal(title, message, content) {
    if (activeModal) closeModal(activeModal);

    const previousFocus = document.activeElement;
    const overlay = document.createElement("div");
    overlay.className =
      "fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/50 p-4";
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) closeModal(modal);
    });

    const dialog = document.createElement("div");
    dialog.className =
      "w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "uiModalTitle");

    const heading = document.createElement("h2");
    heading.id = "uiModalTitle";
    heading.className = "text-xl font-bold text-slate-800";
    heading.textContent = title;

    const body = document.createElement("div");
    body.className = "mt-4";
    body.appendChild(content);

    dialog.appendChild(heading);
    if (message) {
      const description = document.createElement("p");
      description.className = "mt-2 text-sm leading-6 text-slate-600";
      description.textContent = message;
      dialog.appendChild(description);
    }
    dialog.appendChild(body);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    const modal = {
      overlay,
      previousFocus,
      onKeyDown: null,
    };
    modal.onKeyDown = (event) => {
      if (event.key === "Escape") closeModal(modal);
    };
    activeModal = modal;
    document.addEventListener("keydown", modal.onKeyDown);

    return { modal, dialog, body };
  }

  window.showConfirm = (title, message, onConfirm) => {
    const actions = document.createElement("div");
    actions.className = "mt-6 flex justify-end gap-3";

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className =
      "rounded-xl border border-slate-300 px-4 py-2.5 font-semibold text-slate-700 hover:bg-slate-50";
    cancelButton.textContent = "Batal";

    const confirmButton = document.createElement("button");
    confirmButton.type = "button";
    confirmButton.className =
      "rounded-xl bg-blue-700 px-4 py-2.5 font-semibold text-white hover:bg-blue-800";
    confirmButton.textContent = "Ya, Lanjutkan";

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
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = placeholder;
    input.className =
      "w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

    const actions = document.createElement("div");
    actions.className = "mt-6 flex justify-end gap-3";

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className =
      "rounded-xl border border-slate-300 px-4 py-2.5 font-semibold text-slate-700 hover:bg-slate-50";
    cancelButton.textContent = "Batal";

    const submitButton = document.createElement("button");
    submitButton.type = "submit";
    submitButton.className =
      "rounded-xl bg-blue-700 px-4 py-2.5 font-semibold text-white hover:bg-blue-800";
    submitButton.textContent = "Simpan";

    actions.append(cancelButton, submitButton);
    form.append(input, actions);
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
})();
