(function (global) {
  const TAILWIND_STITCH_CONFIG = {
    darkMode: "class",
    theme: {
      extend: {
        colors: {
          primary: "#00355f",
          "primary-container": "#0f4c81",
          "primary-fixed": "#d2e4ff",
          "primary-fixed-dim": "#a0c9ff",
          "on-primary": "#ffffff",
          "on-primary-container": "#8ebdf9",
          secondary: "#006c4a",
          "secondary-container": "#82f5c1",
          "secondary-fixed": "#85f8c4",
          "on-secondary": "#ffffff",
          "on-secondary-container": "#00714e",
          tertiary: "#003756",
          "tertiary-container": "#004e78",
          "tertiary-fixed": "#cce5ff",
          surface: "#f8fafc",
          "surface-container-lowest": "#ffffff",
          "surface-container-low": "#f2f5fc",
          "surface-container": "#eaedff",
          "surface-container-high": "#e2e7ff",
          "on-surface": "#131b2e",
          "on-surface-variant": "#42474f",
          outline: "#727780",
          "outline-variant": "#cbd5e1",
          error: "#ba1a1a",
          "error-container": "#ffdad6",
          "on-error": "#ffffff",
          "on-error-container": "#93000a",
          "inverse-surface": "#1e293b",
          "inverse-on-surface": "#f1f5f9",
        },
        fontFamily: {
          headline: ["Plus Jakarta Sans", "sans-serif"],
          display: ["Plus Jakarta Sans", "sans-serif"],
          body: ["Inter", "sans-serif"],
          label: ["Public Sans", "sans-serif"],
          mono: ["JetBrains Mono", "monospace"],
        },
      },
    },
  };

  if (global.tailwind) {
    global.tailwind.config = TAILWIND_STITCH_CONFIG;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function formatINR(amount) {
    const num = Number(amount || 0);
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number.isFinite(num) ? num : 0);
  }

  function formatDateTime(value) {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function generateIdempotencyKey(prefix) {
    const rand =
      global.crypto && typeof global.crypto.randomUUID === "function"
        ? global.crypto.randomUUID().slice(0, 12).toUpperCase()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`.toUpperCase();
    return `${prefix || "KEY"}-${rand}`;
  }

  function statusBadge(status) {
    const s = String(status || "PENDING").toUpperCase();
    const map = {
      COMPLETED: {
        cls: "bg-secondary-container/70 text-on-secondary-container",
        dot: "bg-secondary",
        label: "Completed",
      },
      ACTIVE: {
        cls: "bg-secondary-container/70 text-on-secondary-container",
        dot: "bg-secondary",
        label: "Active",
      },
      PENDING: {
        cls: "bg-amber-100 text-amber-800",
        dot: "bg-amber-500",
        label: "Pending",
      },
      FAILED: {
        cls: "bg-error-container text-on-error-container",
        dot: "bg-error",
        label: "Failed",
      },
      REJECTED: {
        cls: "bg-error-container text-on-error-container",
        dot: "bg-error",
        label: "Rejected",
      },
      FROZEN: {
        cls: "bg-sky-100 text-sky-800",
        dot: "bg-sky-600",
        label: "Frozen",
      },
      CLOSED: {
        cls: "bg-slate-200 text-slate-700",
        dot: "bg-slate-500",
        label: "Closed",
      },
      REVERSED: {
        cls: "bg-amber-100 text-amber-800",
        dot: "bg-amber-600",
        label: "Reversed",
      },
    };
    const cfg = map[s] || {
      cls: "bg-slate-100 text-slate-700",
      dot: "bg-slate-500",
      label: s,
    };
    return `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${cfg.cls}">
      <span class="w-1.5 h-1.5 rounded-full ${cfg.dot}"></span>
      <span>${escapeHtml(cfg.label)}</span>
    </span>`;
  }

  function showToast(message, variant = "success") {
    const toast = document.getElementById("app-toast");
    const toastMsg = document.getElementById("app-toast-msg");
    const toastIcon = document.getElementById("app-toast-icon");
    if (!toast || !toastMsg) return;

    toastMsg.textContent = message;
    if (toastIcon) {
      toastIcon.textContent = variant === "error" ? "error" : "check_circle";
      toastIcon.className =
        variant === "error"
          ? "material-symbols-outlined text-[18px] text-red-400"
          : "material-symbols-outlined text-[18px] text-secondary-fixed";
    }

    toast.classList.remove("translate-y-16", "opacity-0", "pointer-events-none");
    toast.classList.add("translate-y-0", "opacity-100");

    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
      toast.classList.add("translate-y-16", "opacity-0", "pointer-events-none");
      toast.classList.remove("translate-y-0", "opacity-100");
    }, 2800);
  }

  async function copyToClipboard(text, message) {
    if (!text) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(String(text));
      } else {
        const el = document.createElement("textarea");
        el.value = String(text);
        el.style.position = "fixed";
        el.style.opacity = "0";
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
      }
      showToast(message || "Copied to clipboard");
    } catch (e) {
      showToast("Could not copy automatically", "error");
    }
  }

  async function apiFetch(url, options = {}) {
    const config = {
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      ...options,
    };
    const res = await fetch(url, config);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  global.NexusBank = {
    TAILWIND_STITCH_CONFIG,
    escapeHtml,
    formatINR,
    formatDateTime,
    generateIdempotencyKey,
    statusBadge,
    showToast,
    copyToClipboard,
    apiFetch,
  };
})(window);
