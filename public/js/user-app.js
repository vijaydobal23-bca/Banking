(function () {
  const {
    escapeHtml,
    formatINR,
    formatDateTime,
    generateIdempotencyKey,
    statusBadge,
    showToast,
    copyToClipboard,
    apiFetch,
  } = window.NexusBank;

  const state = {
    user: null,
    account: null,
    balance: 0,
    transactions: [],
    currentView: "dashboard",
    authMode: "signin",
    maskAccountNo: false,
    historyFilter: "ALL",
    historySearch: "",
    verifiedRecipient: null,
    pendingTransfer: null,
    lastReceipt: null,
    lastTransferError: null,
  };

  const els = {
    loadingScreen: document.getElementById("loading-screen"),
    authScreen: document.getElementById("auth-screen"),
    appShell: document.getElementById("app-shell"),
    mainContent: document.getElementById("user-main-content"),
    topbarTitle: document.getElementById("topbar-page-title"),
    sidebarName: document.getElementById("sidebar-user-name"),
    sidebarId: document.getElementById("sidebar-user-id"),
  };

  function setAuthMode(mode) {
    state.authMode = mode;
    const isReg = mode === "register";
    document.getElementById("tab-signin").className = !isReg
      ? "flex-1 py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-all bg-primary-container text-white shadow-sm"
      : "flex-1 py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-all text-on-surface-variant hover:text-on-surface";
    document.getElementById("tab-register").className = isReg
      ? "flex-1 py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-all bg-primary-container text-white shadow-sm"
      : "flex-1 py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-all text-on-surface-variant hover:text-on-surface";

    document.getElementById("field-name-wrap").classList.toggle("hidden", !isReg);
    document.getElementById("password-hint").classList.toggle("hidden", !isReg);
    document.getElementById("auth-name").required = isReg;
    document.getElementById("auth-title").textContent = isReg
      ? "Create Your Bank Profile"
      : "Sign In to NexusBank";
    document.getElementById("auth-desc").textContent = isReg
      ? "Register to submit a bank account opening request (starts at ₹0)."
      : "Access your account balance, transfer funds, and view statements.";
    document.getElementById("auth-submit-text").textContent = isReg
      ? "Create Account"
      : "Sign In";
    document.getElementById("auth-error-box").classList.add("hidden");
  }

  function showAuthError(msg) {
    const box = document.getElementById("auth-error-box");
    document.getElementById("auth-error-msg").textContent = msg;
    box.classList.remove("hidden");
  }

  const VIEW_PATHS = {
    dashboard: "/dashboard",
    "send-money": "/send-money",
    history: "/history",
    account: "/account",
  };

  function getViewFromPath() {
    const path = window.location.pathname.replace(/\/+$/, "") || "/";
    for (const [view, route] of Object.entries(VIEW_PATHS)) {
      if (path === route) return view;
    }
    return "dashboard";
  }

  async function initSession() {
    const initialPath = window.location.pathname.replace(/\/+$/, "") || "/";
    if (initialPath === "/register") {
      setAuthMode("register");
    }
    try {
      const me = await apiFetch("/api/auth/me");
      if (me.user && (me.user.role === "ADMIN" || me.user.role === "EMPLOYEE")) {
        window.location.replace("/admin/overview");
        return;
      }
      state.user = me.user;
      state.currentView = getViewFromPath();
      await refreshBankingData();
      showAuthenticatedApp({ replaceUrl: true });
    } catch (err) {
      showAuthScreen({ replaceUrl: initialPath !== "/" && initialPath !== "/login" && initialPath !== "/register" });
    }
  }

  function showAuthScreen({ replaceUrl = false } = {}) {
    els.loadingScreen.classList.add("hidden");
    els.appShell.classList.add("hidden");
    els.authScreen.classList.remove("hidden");
    if (replaceUrl && window.location.pathname !== "/") {
      window.history.replaceState({}, "", "/");
    }
    window.scrollTo(0, 0);
  }

  function showAuthenticatedApp({ replaceUrl = false } = {}) {
    els.loadingScreen.classList.add("hidden");
    els.authScreen.classList.add("hidden");
    els.appShell.classList.remove("hidden");
    els.sidebarName.textContent = state.user.name;
    els.sidebarId.textContent = `User ID: ${state.user._id}`;
    setView(state.currentView, { pushUrl: !replaceUrl, replaceUrl });
    window.scrollTo(0, 0);
  }

  async function refreshBankingData() {
    const [accRes, txnRes] = await Promise.all([
      apiFetch("/api/accounts/me"),
      apiFetch("/api/transactions/history"),
    ]);
    state.account = accRes.account;
    state.balance = Number(accRes.balance || 0);
    state.transactions = txnRes.transactions || [];
  }

  function updateNavHighlight(view) {
    document.querySelectorAll(".user-nav-btn").forEach((btn) => {
      const active = btn.dataset.nav === view;
      btn.className = active
        ? "user-nav-btn flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold bg-primary-container text-white shadow-sm transition-all text-left"
        : "user-nav-btn flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all text-left";
    });
    document.querySelectorAll(".mobile-nav-btn").forEach((btn) => {
      const active = btn.dataset.nav === view;
      btn.className = active
        ? "mobile-nav-btn flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold text-primary-container"
        : "mobile-nav-btn flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-on-surface-variant";
    });
  }

  function setView(view, { pushUrl = true, replaceUrl = false } = {}) {
    const validView = VIEW_PATHS[view] ? view : "dashboard";
    state.currentView = validView;
    const titles = {
      dashboard: "Dashboard Overview",
      "send-money": "Send Money",
      history: "Transaction History",
      account: "Account & Profile",
    };
    els.topbarTitle.textContent = titles[validView] || "Dashboard";
    const targetUrl = VIEW_PATHS[validView];
    if (replaceUrl && window.location.pathname !== targetUrl) {
      window.history.replaceState({ view: validView }, "", targetUrl);
    } else if (pushUrl && window.location.pathname !== targetUrl) {
      window.history.pushState({ view: validView }, "", targetUrl);
    }
    updateNavHighlight(validView);
    renderCurrentView();
  }

  function getCounterpartyLabel(txn) {
    if (txn.type === "DEPOSIT") {
      return "Branch Cash Counter (Staff Deposit)";
    }
    const isCredit = txn.direction === "CREDIT";
    const other = isCredit ? txn.fromAccount : txn.toAccount;
    const ownerName = other?.accountNumber?.name || "Bank Account";
    const acctNo = other?.assignedAccountNumber || other?._id || "";
    return `${ownerName}${acctNo ? ` (${acctNo})` : ""}`;
  }

  function renderTransactionItems(list, emptyText) {
    if (!list.length) {
      return `
        <div class="p-8 text-center text-sm text-on-surface-variant bg-surface-container-low/50 rounded-xl border border-dashed border-outline-variant">
          <span class="material-symbols-outlined text-[32px] text-outline block mb-1">receipt_long</span>
          ${escapeHtml(emptyText || "No transactions found.")}
        </div>
      `;
    }

    const desktopRows = list
      .map((txn) => {
        const isCredit = txn.direction === "CREDIT";
        const amountSign = txn.status === "FAILED" ? "" : isCredit ? "+" : "-";
        const amountCls =
          txn.status === "FAILED"
            ? "text-outline line-through"
            : isCredit
            ? "text-secondary font-bold"
            : "text-on-surface font-bold";
        const ref = txn.transactionId || txn._id;
        return `
          <tr class="hover:bg-surface-container-low/60 transition-colors border-b border-outline-variant/40 last:border-0">
            <td class="py-3.5 px-4 font-mono-tabular text-xs font-semibold text-primary">${escapeHtml(ref)}</td>
            <td class="py-3.5 px-4">
              <div class="text-sm font-medium text-on-surface">${escapeHtml(getCounterpartyLabel(txn))}</div>
              <div class="text-[11px] text-on-surface-variant">${escapeHtml(txn.failureReason || txn.note || txn.type)}</div>
            </td>
            <td class="py-3.5 px-4">
              <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                isCredit ? "bg-secondary-container/50 text-on-secondary-container" : "bg-surface-container text-on-surface-variant"
              }">
                ${isCredit ? "Credit" : "Debit"}
              </span>
            </td>
            <td class="py-3.5 px-4 text-right font-mono-tabular text-sm ${amountCls}">
              ${amountSign}${escapeHtml(formatINR(txn.amount))}
            </td>
            <td class="py-3.5 px-4 text-xs text-on-surface-variant whitespace-nowrap">${escapeHtml(formatDateTime(txn.createdAt))}</td>
            <td class="py-3.5 px-4 text-center">${statusBadge(txn.status)}</td>
          </tr>
        `;
      })
      .join("");

    const mobileCards = list
      .map((txn) => {
        const isCredit = txn.direction === "CREDIT";
        const amountSign = txn.status === "FAILED" ? "" : isCredit ? "+" : "-";
        const amountCls =
          txn.status === "FAILED"
            ? "text-outline line-through"
            : isCredit
            ? "text-secondary"
            : "text-on-surface";
        const ref = txn.transactionId || txn._id;
        return `
          <div class="p-4 rounded-xl bg-white border border-outline-variant/60 shadow-sm space-y-2">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="text-sm font-semibold text-on-surface truncate">${escapeHtml(getCounterpartyLabel(txn))}</div>
                <div class="text-[11px] font-mono-tabular text-primary truncate">${escapeHtml(ref)}</div>
              </div>
              <div class="text-right shrink-0 font-mono-tabular text-sm font-bold ${amountCls}">
                ${amountSign}${escapeHtml(formatINR(txn.amount))}
              </div>
            </div>
            ${
              txn.failureReason || txn.note
                ? `<div class="text-xs ${txn.status === "FAILED" ? "text-error" : "text-on-surface-variant"}">${escapeHtml(
                    txn.failureReason || txn.note
                  )}</div>`
                : ""
            }
            <div class="flex items-center justify-between pt-1 text-[11px] text-on-surface-variant">
              <span>${escapeHtml(formatDateTime(txn.createdAt))}</span>
              ${statusBadge(txn.status)}
            </div>
          </div>
        `;
      })
      .join("");

    return `
      <div class="hidden md:block overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="bg-surface-container-low text-on-surface-variant text-[11px] font-label uppercase tracking-wider">
              <th class="py-3 px-4 rounded-l-lg">Reference ID</th>
              <th class="py-3 px-4">Counterparty &amp; Details</th>
              <th class="py-3 px-4">Type</th>
              <th class="py-3 px-4 text-right">Amount</th>
              <th class="py-3 px-4">Date &amp; Time</th>
              <th class="py-3 px-4 rounded-r-lg text-center">Status</th>
            </tr>
          </thead>
          <tbody>${desktopRows}</tbody>
        </table>
      </div>
      <div class="md:hidden space-y-3">${mobileCards}</div>
    `;
  }

  function renderAccountStatusSection() {
    const acc = state.account;
    if (!acc) {
      return `
        <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 sm:p-6 shadow-sm space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 class="font-headline font-bold text-lg text-on-surface">Open Your Bank Account</h2>
              <p class="text-xs sm:text-sm text-on-surface-variant mt-0.5">
                Bank accounts require verification and approval by an authorized bank employee. Submit your request below.
              </p>
            </div>
            <span class="self-start px-3 py-1 rounded-full bg-surface-container text-xs font-semibold text-primary">No Account Yet</span>
          </div>

          <form id="account-request-form" class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label for="req-account-type" class="block text-xs font-semibold text-on-surface-variant mb-1">Account Type</label>
              <select id="req-account-type" class="w-full px-3 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm">
                <option value="SAVINGS">Savings Account</option>
                <option value="CURRENT">Current Account</option>
              </select>
            </div>
            <div>
              <label for="req-branch" class="block text-xs font-semibold text-on-surface-variant mb-1">Preferred Branch</label>
              <input id="req-branch" type="text" value="Main Branch" required class="w-full px-3 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm" />
            </div>
            <button type="submit" class="py-2.5 px-4 rounded-xl bg-primary-container hover:bg-primary text-white text-sm font-semibold shadow-sm transition-colors">
              Request Bank Account
            </button>
          </form>
        </div>
      `;
    }

    if (acc.status === "PENDING") {
      return `
        <div class="bg-amber-50 border border-amber-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div class="flex items-start gap-3">
            <div class="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <span class="material-symbols-outlined">pending_actions</span>
            </div>
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h2 class="font-headline font-bold text-base text-amber-950">Account Opening Request Pending Review</h2>
                ${statusBadge("PENDING")}
              </div>
              <p class="text-xs sm:text-sm text-amber-900 mt-1">
                A bank admin or employee will verify your profile and assign your unique bank account number. Once approved, your initial balance will be ₹0.00.
              </p>
              <p class="text-xs font-mono-tabular text-amber-800 mt-1.5">
                Requested Type: ${escapeHtml(acc.accountType)} • Branch: ${escapeHtml(acc.branch)}
              </p>
            </div>
          </div>
        </div>
      `;
    }

    if (acc.status === "REJECTED") {
      return `
        <div class="bg-error-container/40 border border-error/30 rounded-2xl p-5 sm:p-6 space-y-4">
          <div class="flex items-start gap-3">
            <span class="material-symbols-outlined text-error">cancel</span>
            <div>
              <h2 class="font-headline font-bold text-base text-on-error-container">Previous Account Request Rejected</h2>
              <p class="text-xs sm:text-sm text-on-error-container mt-0.5">
                Reason: ${escapeHtml(acc.rejectionReason || "Please review your details and resubmit.")}
              </p>
            </div>
          </div>
          <form id="account-request-form" class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label for="req-account-type" class="block text-xs font-semibold text-on-surface-variant mb-1">Account Type</label>
              <select id="req-account-type" class="w-full px-3 py-2.5 rounded-xl bg-white border border-outline-variant text-sm">
                <option value="SAVINGS">Savings Account</option>
                <option value="CURRENT">Current Account</option>
              </select>
            </div>
            <div>
              <label for="req-branch" class="block text-xs font-semibold text-on-surface-variant mb-1">Preferred Branch</label>
              <input id="req-branch" type="text" value="Main Branch" required class="w-full px-3 py-2.5 rounded-xl bg-white border border-outline-variant text-sm" />
            </div>
            <button type="submit" class="py-2.5 px-4 rounded-xl bg-primary-container hover:bg-primary text-white text-sm font-semibold shadow-sm transition-colors">
              Resubmit Request
            </button>
          </form>
        </div>
      `;
    }

    return "";
  }

  function renderDashboard() {
    const acc = state.account;
    const acctNo = acc?.assignedAccountNumber || (acc ? String(acc._id) : "Not Assigned Yet");
    const maskedNo =
      acc?.assignedAccountNumber && state.maskAccountNo
        ? `•••• ${acc.assignedAccountNumber.slice(-4)}`
        : acctNo;

    const recent = state.transactions.slice(0, 5);

    return `
      <!-- Hero Balance Card -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div class="lg:col-span-8 bg-white rounded-2xl border border-outline-variant/60 p-5 sm:p-7 shadow-sm flex flex-col justify-between relative overflow-hidden">
          <div class="absolute -right-16 -top-16 w-56 h-56 rounded-full bg-primary-fixed/35 blur-3xl pointer-events-none"></div>
          <div class="relative z-10 space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-xs font-semibold text-primary">
                <span class="material-symbols-outlined text-[15px]">currency_rupee</span>
                INR (₹) • ${escapeHtml(acc?.accountType || "BANKING PROFILE")}
              </span>
              ${acc ? statusBadge(acc.status) : statusBadge("PENDING")}
            </div>

            <div>
              <div class="text-xs font-label uppercase tracking-wider text-on-surface-variant font-bold">Available Balance</div>
              <div class="mt-1 font-mono-tabular text-3xl sm:text-4xl lg:text-5xl font-extrabold text-on-surface tracking-tight" id="dashboard-balance">
                ${escapeHtml(formatINR(state.balance))}
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-surface-container-low">
              <div>
                <span class="text-[11px] font-label uppercase text-on-surface-variant block">Account Number</span>
                <div class="flex items-center gap-1.5 mt-1">
                  <span class="font-mono-tabular text-xs sm:text-sm font-bold text-on-surface truncate">${escapeHtml(maskedNo)}</span>
                  ${
                    acc?.assignedAccountNumber
                      ? `<button id="toggle-mask-btn" type="button" class="text-outline hover:text-primary" title="Mask/Unmask">
                          <span class="material-symbols-outlined text-[16px]">${state.maskAccountNo ? "visibility" : "visibility_off"}</span>
                        </button>
                        <button data-copy="${escapeHtml(acc.assignedAccountNumber)}" data-copy-msg="Account Number copied" type="button" class="copy-btn text-outline hover:text-primary" title="Copy">
                          <span class="material-symbols-outlined text-[16px]">content_copy</span>
                        </button>`
                      : ""
                  }
                </div>
              </div>
              <div>
                <span class="text-[11px] font-label uppercase text-on-surface-variant block">Your User ID</span>
                <div class="flex items-center gap-1.5 mt-1">
                  <span class="font-mono-tabular text-xs font-semibold text-on-surface truncate">${escapeHtml(state.user._id)}</span>
                  <button data-copy="${escapeHtml(state.user._id)}" data-copy-msg="User ID copied" type="button" class="copy-btn text-outline hover:text-primary shrink-0" title="Copy User ID">
                    <span class="material-symbols-outlined text-[16px]">content_copy</span>
                  </button>
                </div>
              </div>
              <div>
                <span class="text-[11px] font-label uppercase text-on-surface-variant block">Branch &amp; IFSC</span>
                <div class="font-mono-tabular text-xs font-semibold text-on-surface mt-1 truncate">
                  ${escapeHtml(acc?.branch || "Pending")} • ${escapeHtml(acc?.ifscCode || "—")}
                </div>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-3 pt-1">
              <button
                data-goto="send-money"
                type="button"
                ${!acc || acc.status !== "ACTIVE" ? "disabled" : ""}
                class="goto-btn inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-white font-semibold text-sm shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span class="material-symbols-outlined text-[18px]">send</span>
                <span>Send Money</span>
              </button>
              <button
                data-goto="history"
                type="button"
                class="goto-btn inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-sm transition-colors"
              >
                <span class="material-symbols-outlined text-[18px]">receipt_long</span>
                <span>Transaction History</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Branch Deposit Policy Notice (Strictly NO Add Money / Self Deposit button) -->
        <div class="lg:col-span-4 bg-primary text-white rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col justify-between gap-4">
          <div class="space-y-3">
            <div class="flex items-center gap-2.5">
              <div class="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                <span class="material-symbols-outlined text-secondary-fixed text-[22px]">storefront</span>
              </div>
              <div>
                <span class="text-[10px] font-label uppercase tracking-widest text-primary-fixed-dim block">Cash Deposit Policy</span>
                <h2 class="font-headline font-bold text-base">Visit a Branch to Deposit Cash</h2>
              </div>
            </div>
            <p class="text-xs sm:text-sm text-primary-fixed/90 leading-relaxed">
              For security and compliance, users cannot deposit money or add balance online. To deposit cash, please visit your nearest NexusBank branch and hand the cash to an authorized bank employee with your <strong>User ID</strong> or <strong>Account Number</strong>.
            </p>
          </div>
          <div class="p-3 rounded-xl bg-white/10 text-xs space-y-1">
            <div class="flex justify-between">
              <span class="text-primary-fixed/80">Counter Hours</span>
              <span class="font-mono-tabular font-semibold">Mon–Sat, 9:30–16:30</span>
            </div>
            <div class="flex justify-between">
              <span class="text-primary-fixed/80">Opening Balance</span>
              <span class="font-mono-tabular font-semibold">₹0.00</span>
            </div>
          </div>
        </div>
      </div>

      ${renderAccountStatusSection()}

      <!-- Recent Transactions -->
      <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 sm:p-6 shadow-sm space-y-4">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h2 class="font-headline font-bold text-lg text-on-surface">Recent Transactions</h2>
            <p class="text-xs text-on-surface-variant">Latest transfers and branch cash deposits</p>
          </div>
          <button data-goto="history" type="button" class="goto-btn text-xs sm:text-sm font-semibold text-primary-container hover:underline">
            View All →
          </button>
        </div>
        ${renderTransactionItems(recent, "No transactions yet. Transfers and branch cash deposits will appear here.")}
      </div>
    `;
  }

  function renderSendMoney() {
    const acc = state.account;
    if (!acc || acc.status !== "ACTIVE") {
      return `
        <div class="bg-white rounded-2xl border border-outline-variant/60 p-6 sm:p-8 text-center max-w-xl mx-auto space-y-4">
          <div class="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <span class="material-symbols-outlined text-[26px]">lock</span>
          </div>
          <h2 class="font-headline font-bold text-xl text-on-surface">Active Bank Account Required</h2>
          <p class="text-sm text-on-surface-variant">
            ${
              !acc
                ? "You need an approved bank account before sending money. Submit an account-opening request from your Dashboard."
                : `Your bank account status is currently ${escapeHtml(acc.status)}. Only ACTIVE accounts can transfer funds.`
            }
          </p>
          <button data-goto="dashboard" type="button" class="goto-btn px-5 py-2.5 rounded-xl bg-primary-container text-white text-sm font-semibold">
            Return to Dashboard
          </button>
        </div>
      `;
    }

    const r = state.verifiedRecipient;
    const receipt = state.lastReceipt;
    const errMsg = state.lastTransferError;

    return `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div class="lg:col-span-7 space-y-6">
          <!-- Step 1: Verify Receiver -->
          <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 sm:p-6 shadow-sm space-y-4">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2.5">
                <span class="w-7 h-7 rounded-lg bg-surface-container text-primary font-mono-tabular text-xs font-bold flex items-center justify-center">01</span>
                <h2 class="font-headline font-bold text-base text-on-surface">Verify Receiver</h2>
              </div>
              <span class="text-xs text-on-surface-variant">Balance: <strong class="font-mono-tabular text-primary">${escapeHtml(formatINR(state.balance))}</strong></span>
            </div>

            <form id="verify-recipient-form" class="flex flex-col sm:flex-row gap-2.5">
              <input
                id="receiver-identifier-input"
                type="text"
                required
                value="${escapeHtml(r?.accountNo || r?.userId || "")}"
                placeholder="Enter Receiver User ID, Account ID, or Account No (e.g. NXBK...)"
                class="flex-1 px-3.5 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
              <button
                id="verify-recipient-btn"
                type="submit"
                class="px-5 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-white text-sm font-semibold shrink-0 flex items-center justify-center gap-1.5"
              >
                <span class="material-symbols-outlined text-[18px]">verified</span>
                <span>Verify Receiver</span>
              </button>
            </form>

            ${
              r
                ? `
                  <div class="p-4 rounded-xl bg-secondary-container/25 border border-secondary/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div class="space-y-1">
                      <div class="flex items-center gap-1.5">
                        <span class="font-headline font-bold text-sm text-on-surface">${escapeHtml(r.name)}</span>
                        <span class="material-symbols-outlined text-secondary text-[18px]">check_circle</span>
                      </div>
                      <div class="text-xs font-mono-tabular text-on-surface-variant">
                        Account: ${escapeHtml(r.accountNo)} • User ID: ${escapeHtml(r.userId)}
                      </div>
                      <div class="text-xs text-on-surface-variant">
                        ${escapeHtml(r.accountType)} • ${escapeHtml(r.branch)} (${escapeHtml(r.ifscCode)})
                      </div>
                    </div>
                    <span class="self-start sm:self-center px-2.5 py-1 rounded-full bg-secondary text-white text-[11px] font-semibold">Verified</span>
                  </div>
                `
                : `<p class="text-xs text-on-surface-variant">Verify the recipient ID first so we can confirm their account details before you send money.</p>`
            }
          </div>

          <!-- Step 2: Transfer Amount -->
          <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 sm:p-6 shadow-sm space-y-4">
            <div class="flex items-center gap-2.5">
              <span class="w-7 h-7 rounded-lg bg-surface-container text-primary font-mono-tabular text-xs font-bold flex items-center justify-center">02</span>
              <h2 class="font-headline font-bold text-base text-on-surface">Enter Transfer Amount</h2>
            </div>

            <form id="send-money-form" class="space-y-4">
              <div>
                <label for="transfer-amount" class="block text-xs font-semibold text-on-surface-variant uppercase mb-1.5">Amount (INR ₹)</label>
                <div class="relative">
                  <span class="absolute left-4 top-1/2 -translate-y-1/2 font-mono-tabular text-xl font-bold text-primary">₹</span>
                  <input
                    id="transfer-amount"
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    placeholder="0.00"
                    class="w-full pl-9 pr-4 py-3 rounded-xl bg-surface border border-outline-variant font-mono-tabular text-2xl font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                  />
                </div>
                <div class="flex flex-wrap gap-2 mt-2.5">
                  <button type="button" data-amt="500" class="quick-amt px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-mono-tabular font-semibold">+ ₹500</button>
                  <button type="button" data-amt="1000" class="quick-amt px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-mono-tabular font-semibold">+ ₹1,000</button>
                  <button type="button" data-amt="5000" class="quick-amt px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-mono-tabular font-semibold">+ ₹5,000</button>
                </div>
              </div>

              <div>
                <label for="transfer-note" class="block text-xs font-semibold text-on-surface-variant uppercase mb-1.5">Reference Note (Optional)</label>
                <input
                  id="transfer-note"
                  type="text"
                  maxlength="200"
                  placeholder="e.g. Rent payment or invoice settlement"
                  class="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                />
              </div>

              <button
                type="submit"
                ${!r ? "disabled" : ""}
                class="w-full py-3 px-4 rounded-xl bg-primary-container hover:bg-primary text-white font-headline font-semibold text-sm shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span>Review &amp; Confirm Transfer</span>
                <span class="material-symbols-outlined text-[18px]">arrow_forward</span>
              </button>
            </form>
          </div>
        </div>

        <!-- Right Column: Receipt or Safety Feedback -->
        <div class="lg:col-span-5 space-y-6">
          ${
            receipt
              ? `
                <div class="bg-white rounded-2xl border-2 border-secondary/40 p-6 shadow-sm space-y-4">
                  <div class="flex items-center gap-3">
                    <div class="w-11 h-11 rounded-full bg-secondary-container text-secondary flex items-center justify-center shrink-0">
                      <span class="material-symbols-outlined text-[26px]">check_circle</span>
                    </div>
                    <div>
                      <h3 class="font-headline font-bold text-base text-on-surface">Transfer Successful</h3>
                      <p class="text-xs text-on-surface-variant">${escapeHtml(formatDateTime(receipt.createdAt))}</p>
                    </div>
                  </div>
                  <div class="font-mono-tabular text-3xl font-extrabold text-primary">${escapeHtml(formatINR(receipt.amount))}</div>
                  <div class="bg-surface-container-low rounded-xl p-3.5 space-y-2 text-xs">
                    <div class="flex justify-between gap-2">
                      <span class="text-on-surface-variant">Transaction Ref ID</span>
                      <button type="button" data-copy="${escapeHtml(receipt.transactionId || receipt._id)}" data-copy-msg="Transaction ID copied" class="copy-btn font-mono-tabular font-bold text-primary hover:underline">
                        ${escapeHtml(receipt.transactionId || receipt._id)}
                      </button>
                    </div>
                    <div class="flex justify-between gap-2">
                      <span class="text-on-surface-variant">Updated Balance</span>
                      <span class="font-mono-tabular font-bold text-secondary">${escapeHtml(formatINR(state.balance))}</span>
                    </div>
                    <div class="flex justify-between gap-2">
                      <span class="text-on-surface-variant">Status</span>
                      ${statusBadge(receipt.status)}
                    </div>
                  </div>
                </div>
              `
              : ""
          }

          ${
            errMsg
              ? `
                <div class="bg-error-container/50 border border-error/40 rounded-2xl p-5 space-y-2">
                  <div class="flex items-center gap-2 text-on-error-container font-headline font-bold text-sm">
                    <span class="material-symbols-outlined text-[20px]">error</span>
                    <span>Transfer Rejected / Rolled Back</span>
                  </div>
                  <p class="text-xs sm:text-sm text-on-error-container">${escapeHtml(errMsg)}</p>
                  <p class="text-[11px] text-on-error-container/80">Your account balance remains safe at ${escapeHtml(formatINR(state.balance))}.</p>
                </div>
              `
              : ""
          }

          <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 shadow-sm space-y-3">
            <h3 class="font-headline font-bold text-sm text-on-surface flex items-center gap-2">
              <span class="material-symbols-outlined text-primary text-[18px]">shield</span>
              Transaction Safety Guarantees
            </h3>
            <ul class="text-xs text-on-surface-variant space-y-2 list-disc pl-4">
              <li>Available balance is validated strictly on the server inside an atomic database session.</li>
              <li>Both debit and credit entries succeed together or roll back completely.</li>
              <li>Each confirmation generates a unique idempotency key to prevent duplicate charges.</li>
            </ul>
          </div>
        </div>
      </div>
    `;
  }

  function renderHistory() {
    const query = state.historySearch.trim().toLowerCase();
    const filtered = state.transactions.filter((txn) => {
      if (state.historyFilter === "CREDIT" && txn.direction !== "CREDIT") return false;
      if (state.historyFilter === "DEBIT" && txn.direction !== "DEBIT") return false;
      if (
        ["COMPLETED", "PENDING", "FAILED"].includes(state.historyFilter) &&
        txn.status !== state.historyFilter
      ) {
        return false;
      }
      if (!query) return true;
      const hay = [
        txn.transactionId,
        txn._id,
        txn.type,
        txn.status,
        txn.note,
        txn.failureReason,
        getCounterpartyLabel(txn),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(query);
    });

    const filters = [
      { id: "ALL", label: "All" },
      { id: "CREDIT", label: "Credits" },
      { id: "DEBIT", label: "Debits" },
      { id: "COMPLETED", label: "Completed" },
      { id: "PENDING", label: "Pending" },
      { id: "FAILED", label: "Failed" },
    ];

    return `
      <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 sm:p-6 shadow-sm space-y-5">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 class="font-headline font-bold text-lg text-on-surface">Complete Transaction History</h2>
            <p class="text-xs text-on-surface-variant">Includes transfers sent, transfers received, branch deposits, and failed attempts</p>
          </div>
          <div class="relative w-full lg:w-72">
            <span class="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-outline">search</span>
            <input
              id="history-search-input"
              type="text"
              value="${escapeHtml(state.historySearch)}"
              placeholder="Search ref ID, name, note..."
              class="w-full pl-9 pr-3.5 py-2 rounded-xl bg-surface border border-outline-variant text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary-container/30"
            />
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          ${filters
            .map(
              (f) => `
              <button
                type="button"
                data-hfilter="${f.id}"
                class="history-filter-btn px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  state.historyFilter === f.id
                    ? "bg-primary-container text-white"
                    : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                }"
              >
                ${f.label}
              </button>
            `
            )
            .join("")}
        </div>

        ${renderTransactionItems(filtered, "No transactions match your current filter.")}
      </div>
    `;
  }

  function renderAccountProfile() {
    const acc = state.account;
    const u = state.user;
    return `
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 sm:p-6 shadow-sm space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="font-headline font-bold text-lg text-on-surface">Bank Account Information</h2>
            ${acc ? statusBadge(acc.status) : statusBadge("PENDING")}
          </div>

          ${
            acc
              ? `
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div class="p-3.5 rounded-xl bg-surface-container-low">
                    <span class="text-[11px] font-label uppercase text-on-surface-variant block">Account Number</span>
                    <span class="font-mono-tabular font-bold text-on-surface mt-1 block">${escapeHtml(
                      acc.assignedAccountNumber || "Pending Assignment"
                    )}</span>
                  </div>
                  <div class="p-3.5 rounded-xl bg-surface-container-low">
                    <span class="text-[11px] font-label uppercase text-on-surface-variant block">Account Record ID</span>
                    <span class="font-mono-tabular text-xs font-semibold text-on-surface mt-1 block break-all">${escapeHtml(acc._id)}</span>
                  </div>
                  <div class="p-3.5 rounded-xl bg-surface-container-low">
                    <span class="text-[11px] font-label uppercase text-on-surface-variant block">Account Type</span>
                    <span class="font-semibold text-on-surface mt-1 block">${escapeHtml(acc.accountType)}</span>
                  </div>
                  <div class="p-3.5 rounded-xl bg-surface-container-low">
                    <span class="text-[11px] font-label uppercase text-on-surface-variant block">IFSC Code</span>
                    <span class="font-mono-tabular font-semibold text-on-surface mt-1 block">${escapeHtml(acc.ifscCode)}</span>
                  </div>
                  <div class="p-3.5 rounded-xl bg-surface-container-low">
                    <span class="text-[11px] font-label uppercase text-on-surface-variant block">Branch</span>
                    <span class="font-semibold text-on-surface mt-1 block">${escapeHtml(acc.branch)}</span>
                  </div>
                  <div class="p-3.5 rounded-xl bg-surface-container-low">
                    <span class="text-[11px] font-label uppercase text-on-surface-variant block">Currency</span>
                    <span class="font-mono-tabular font-semibold text-on-surface mt-1 block">${escapeHtml(acc.currency)} (₹)</span>
                  </div>
                </div>
              `
              : `<p class="text-sm text-on-surface-variant">No bank account has been opened for your profile yet. Go to Dashboard to submit an account-opening request.</p>`
          }
        </div>

        <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 sm:p-6 shadow-sm space-y-4">
          <h2 class="font-headline font-bold text-lg text-on-surface">Customer Profile</h2>
          <div class="space-y-3 text-sm">
            <div class="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-2">
              <div>
                <span class="text-[11px] font-label uppercase text-on-surface-variant block">Full Name</span>
                <span class="font-semibold text-on-surface">${escapeHtml(u.name)}</span>
              </div>
              <span class="px-2.5 py-1 rounded-full bg-primary-fixed text-primary text-xs font-semibold">${escapeHtml(u.role)}</span>
            </div>
            <div class="p-3.5 rounded-xl bg-surface-container-low">
              <span class="text-[11px] font-label uppercase text-on-surface-variant block">Email Address</span>
              <span class="font-medium text-on-surface">${escapeHtml(u.email)}</span>
            </div>
            <div class="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-2">
              <div class="min-w-0">
                <span class="text-[11px] font-label uppercase text-on-surface-variant block">Unique User ID (Share for Transfers &amp; Branch Deposits)</span>
                <span class="font-mono-tabular text-xs font-semibold text-on-surface break-all">${escapeHtml(u._id)}</span>
              </div>
              <button data-copy="${escapeHtml(u._id)}" data-copy-msg="User ID copied" type="button" class="copy-btn p-2 rounded-lg bg-white hover:bg-surface-container text-primary shrink-0">
                <span class="material-symbols-outlined text-[18px]">content_copy</span>
              </button>
            </div>
            <div class="p-3.5 rounded-xl bg-surface-container-low">
              <span class="text-[11px] font-label uppercase text-on-surface-variant block">Member Since</span>
              <span class="font-medium text-on-surface">${escapeHtml(formatDateTime(u.createdAt))}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderCurrentView() {
    if (state.currentView === "dashboard") {
      els.mainContent.innerHTML = renderDashboard();
    } else if (state.currentView === "send-money") {
      els.mainContent.innerHTML = renderSendMoney();
    } else if (state.currentView === "history") {
      els.mainContent.innerHTML = renderHistory();
    } else if (state.currentView === "account") {
      els.mainContent.innerHTML = renderAccountProfile();
    }
    bindViewHandlers();
  }

  function bindViewHandlers() {
    document.querySelectorAll(".goto-btn").forEach((btn) => {
      btn.addEventListener("click", () => setView(btn.dataset.goto));
    });

    document.querySelectorAll(".copy-btn").forEach((btn) => {
      btn.addEventListener("click", () =>
        copyToClipboard(btn.dataset.copy, btn.dataset.copyMsg)
      );
    });

    const maskBtn = document.getElementById("toggle-mask-btn");
    if (maskBtn) {
      maskBtn.addEventListener("click", () => {
        state.maskAccountNo = !state.maskAccountNo;
        renderCurrentView();
      });
    }

    const reqForm = document.getElementById("account-request-form");
    if (reqForm) {
      reqForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const accountType = document.getElementById("req-account-type").value;
        const branch = document.getElementById("req-branch").value.trim();
        try {
          const res = await apiFetch("/api/accounts/request", {
            method: "POST",
            body: JSON.stringify({ accountType, branch }),
          });
          showToast(res.message);
          await refreshBankingData();
          renderCurrentView();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    }

    const verifyForm = document.getElementById("verify-recipient-form");
    if (verifyForm) {
      verifyForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const identifier = document.getElementById("receiver-identifier-input").value.trim();
        if (!identifier) return;
        state.lastTransferError = null;
        try {
          const res = await apiFetch(`/api/accounts/lookup/${encodeURIComponent(identifier)}`);
          state.verifiedRecipient = res.recipient;
          showToast(`Verified: ${res.recipient.name}`);
          renderCurrentView();
        } catch (err) {
          state.verifiedRecipient = null;
          showToast(err.message, "error");
          renderCurrentView();
        }
      });
    }

    document.querySelectorAll(".quick-amt").forEach((btn) => {
      btn.addEventListener("click", () => {
        const input = document.getElementById("transfer-amount");
        const cur = Number(input.value || 0);
        input.value = cur + Number(btn.dataset.amt);
      });
    });

    const sendForm = document.getElementById("send-money-form");
    if (sendForm) {
      sendForm.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!state.verifiedRecipient) {
          showToast("Verify the recipient first", "error");
          return;
        }
        const amount = Number(document.getElementById("transfer-amount").value);
        const note = document.getElementById("transfer-note").value.trim();
        if (!Number.isFinite(amount) || amount <= 0) {
          showToast("Enter a valid positive amount", "error");
          return;
        }
        state.pendingTransfer = {
          fromAccount: state.account._id,
          toAccount: state.verifiedRecipient.accountId,
          amount,
          note,
          idempotencyKey: generateIdempotencyKey("TXN"),
        };
        openConfirmModal();
      });
    }

    document.querySelectorAll(".history-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.historyFilter = btn.dataset.hfilter;
        renderCurrentView();
      });
    });

    const histSearch = document.getElementById("history-search-input");
    if (histSearch) {
      histSearch.addEventListener("input", (e) => {
        state.historySearch = e.target.value;
        renderCurrentView();
        const fresh = document.getElementById("history-search-input");
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(fresh.value.length, fresh.value.length);
        }
      });
    }
  }

  function openConfirmModal() {
    const p = state.pendingTransfer;
    const r = state.verifiedRecipient;
    if (!p || !r) return;
    document.getElementById("confirm-receiver-name").textContent = r.name;
    document.getElementById("confirm-receiver-acct").textContent = r.accountNo;
    document.getElementById("confirm-amount").textContent = formatINR(p.amount);
    document.getElementById("confirm-idemp").textContent = p.idempotencyKey;
    document.getElementById("confirm-transfer-modal").classList.remove("hidden");
  }

  function closeConfirmModal() {
    document.getElementById("confirm-transfer-modal").classList.add("hidden");
  }

  async function executePendingTransfer() {
    if (!state.pendingTransfer) return;
    const btn = document.getElementById("execute-confirm-transfer");
    btn.disabled = true;
    btn.textContent = "Processing...";
    state.lastReceipt = null;
    state.lastTransferError = null;

    try {
      const res = await apiFetch("/api/transactions/transaction", {
        method: "POST",
        body: JSON.stringify(state.pendingTransfer),
      });
      state.lastReceipt = res.transaction;
      state.pendingTransfer = null;
      closeConfirmModal();
      await refreshBankingData();
      showToast("Transfer completed successfully!");
      renderCurrentView();
    } catch (err) {
      state.lastTransferError = err.message;
      state.pendingTransfer = null;
      closeConfirmModal();
      await refreshBankingData();
      showToast(err.message, "error");
      renderCurrentView();
    } finally {
      btn.disabled = false;
      btn.textContent = "Confirm & Pay";
    }
  }

  async function logout() {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch (e) {}
    state.user = null;
    state.account = null;
    state.transactions = [];
    state.currentView = "dashboard";
    document.getElementById("auth-password").value = "";
    window.history.pushState({}, "", "/");
    showAuthScreen();
  }

  // Event wiring
  document.getElementById("tab-signin").addEventListener("click", () => setAuthMode("signin"));
  document.getElementById("tab-register").addEventListener("click", () => setAuthMode("register"));

  document.getElementById("toggle-auth-password").addEventListener("click", () => {
    const input = document.getElementById("auth-password");
    const icon = document.querySelector("#toggle-auth-password span");
    if (input.type === "password") {
      input.type = "text";
      icon.textContent = "visibility_off";
    } else {
      input.type = "password";
      icon.textContent = "visibility";
    }
  });

  document.getElementById("user-auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("auth-submit-btn");
    const name = document.getElementById("auth-name").value.trim();
    const email = document.getElementById("auth-email").value.trim();
    const password = document.getElementById("auth-password").value;

    document.getElementById("auth-error-box").classList.add("hidden");
    btn.disabled = true;

    try {
      const endpoint =
        state.authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      const body =
        state.authMode === "register" ? { name, email, password } : { email, password };
      const res = await apiFetch(endpoint, {
        method: "POST",
        body: JSON.stringify(body),
      });

      if (res.user && (res.user.role === "ADMIN" || res.user.role === "EMPLOYEE")) {
        window.location.replace("/admin/overview");
        return;
      }

      state.user = res.user;
      state.currentView = "dashboard";
      await refreshBankingData();
      showAuthenticatedApp();
      showToast(res.message);
    } catch (err) {
      showAuthError(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  document.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.nav));
  });

  document.getElementById("refresh-data-btn").addEventListener("click", async () => {
    try {
      await refreshBankingData();
      renderCurrentView();
      showToast("Data refreshed");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  document.getElementById("desktop-logout-btn").addEventListener("click", logout);
  document.getElementById("mobile-logout-btn").addEventListener("click", logout);
  document.getElementById("close-confirm-modal").addEventListener("click", closeConfirmModal);
  document.getElementById("cancel-confirm-transfer").addEventListener("click", closeConfirmModal);
  document.getElementById("execute-confirm-transfer").addEventListener("click", executePendingTransfer);

  window.addEventListener("popstate", () => {
    if (state.user) {
      setView(getViewFromPath(), { pushUrl: false });
    }
  });

  setAuthMode("signin");
  initSession();
})();
