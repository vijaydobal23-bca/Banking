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
    staff: null,
    stats: null,
    recentTransactions: [],
    users: [],
    allTransactions: [],
    currentView: "overview",
    userSearch: "",
    userStatusFilter: "ALL",
    txnFilter: "ALL",
    txnSearch: "",
    depositTarget: null,
    lastDepositReceipt: null,
    modalTarget: null,
  };

  const els = {
    loading: document.getElementById("admin-loading"),
    loginScreen: document.getElementById("admin-login-screen"),
    shell: document.getElementById("admin-shell"),
    main: document.getElementById("admin-main-content"),
    topbarTitle: document.getElementById("admin-topbar-title"),
  };

  const ADMIN_PATHS = {
    overview: "/admin/overview",
    users: "/admin/users",
    approvals: "/admin/approvals",
    deposit: "/admin/deposit",
    transactions: "/admin/transactions",
    failed: "/admin/failed",
  };

  function getAdminViewFromPath() {
    const path = window.location.pathname.replace(/\/+$/, "") || "/admin";
    for (const [view, route] of Object.entries(ADMIN_PATHS)) {
      if (path === route) return view;
    }
    return "overview";
  }

  async function initAdmin() {
    try {
      const me = await apiFetch("/api/auth/me");
      if (me.user && (me.user.role === "ADMIN" || me.user.role === "EMPLOYEE")) {
        state.staff = me.user;
        state.currentView = getAdminViewFromPath();
        await refreshAllAdminData();
        showAdminShell({ replaceUrl: true });
      } else {
        showAdminLogin("Customer accounts cannot access the Staff Console. Sign in with staff credentials.", { replaceUrl: true });
      }
    } catch (err) {
      showAdminLogin(undefined, { replaceUrl: true });
    }
  }

  function showAdminLogin(optionalMsg, { replaceUrl = false } = {}) {
    els.loading.classList.add("hidden");
    els.shell.classList.add("hidden");
    els.loginScreen.classList.remove("hidden");
    if (replaceUrl && window.location.pathname !== "/admin" && window.location.pathname !== "/admin-login") {
      window.history.replaceState({}, "", "/admin");
    }
    window.scrollTo(0, 0);
    if (optionalMsg) {
      const box = document.getElementById("admin-login-error");
      document.getElementById("admin-login-error-msg").textContent = optionalMsg;
      box.classList.remove("hidden");
    }
  }

  function showAdminShell({ replaceUrl = false } = {}) {
    els.loading.classList.add("hidden");
    els.loginScreen.classList.add("hidden");
    els.shell.classList.remove("hidden");
    document.getElementById("sidebar-staff-name").textContent = state.staff.name;
    document.getElementById("sidebar-staff-id").textContent = `Staff ID: ${state.staff._id}`;
    document.getElementById("sidebar-staff-role").textContent = `${state.staff.role} CLEARANCE`;
    setAdminView(state.currentView, { pushUrl: !replaceUrl, replaceUrl });
    window.scrollTo(0, 0);
  }

  async function refreshAllAdminData() {
    const [statsRes, usersRes, txnsRes] = await Promise.all([
      apiFetch("/api/admin/stats"),
      apiFetch("/api/admin/users"),
      apiFetch("/api/admin/transactions"),
    ]);
    state.stats = statsRes.stats;
    state.recentTransactions = statsRes.recentTransactions || [];
    state.users = usersRes.users || [];
    state.allTransactions = txnsRes.transactions || [];
    updateBadges();
  }

  function updateBadges() {
    const pendingBadge = document.getElementById("nav-pending-badge");
    const failedBadge = document.getElementById("nav-failed-badge");
    const pendingCount = state.stats?.pendingRequests || 0;
    const failedCount = state.stats?.failedTransactions || 0;

    if (pendingBadge) {
      pendingBadge.textContent = String(pendingCount);
      pendingBadge.classList.toggle("hidden", pendingCount === 0);
    }
    if (failedBadge) {
      failedBadge.textContent = String(failedCount);
      failedBadge.classList.toggle("hidden", failedCount === 0);
    }
  }

  function setAdminView(view, { pushUrl = true, replaceUrl = false } = {}) {
    const validView = ADMIN_PATHS[view] ? view : "overview";
    state.currentView = validView;
    const titles = {
      overview: "Staff Operations Overview",
      users: "User Management",
      approvals: "Bank Account Creation & Approvals",
      deposit: "Manual Cash Deposit Counter",
      transactions: "All Bank Transactions",
      failed: "Failed Transactions Audit",
    };
    els.topbarTitle.textContent = titles[validView] || "Staff Console";
    const targetUrl = ADMIN_PATHS[validView];
    if (replaceUrl && window.location.pathname !== targetUrl) {
      window.history.replaceState({ view: validView }, "", targetUrl);
    } else if (pushUrl && window.location.pathname !== targetUrl) {
      window.history.pushState({ view: validView }, "", targetUrl);
    }

    document.querySelectorAll(".admin-nav-btn").forEach((btn) => {
      const active = btn.dataset.anav === view;
      btn.className = active
        ? "admin-nav-btn flex items-center justify-between px-4 py-2.5 rounded-xl text-sm font-bold bg-white text-primary shadow-sm transition-colors text-left"
        : "admin-nav-btn flex items-center justify-between px-4 py-2.5 rounded-xl text-sm font-medium text-primary-fixed hover:bg-white/10 transition-colors text-left";
    });

    document.querySelectorAll(".admin-mobile-nav").forEach((btn) => {
      const active = btn.dataset.anav === view;
      btn.className = active
        ? "admin-mobile-nav flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold text-primary-container"
        : "admin-mobile-nav flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-on-surface-variant";
    });

    document.querySelectorAll(".admin-chip").forEach((btn) => {
      const active = btn.dataset.anav === view;
      btn.className = active
        ? "admin-chip px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap bg-primary-container text-white"
        : "admin-chip px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap bg-surface-container-low text-on-surface-variant";
    });

    renderAdminView();
  }

  function renderAdminTransactionsList(list, emptyMsg) {
    if (!list.length) {
      return `
        <div class="p-8 text-center text-sm text-on-surface-variant bg-surface-container-low/50 rounded-xl border border-dashed border-outline-variant">
          ${escapeHtml(emptyMsg || "No transactions found.")}
        </div>
      `;
    }

    const rows = list
      .map((t) => {
        const fromLabel = t.fromAccount?.systemAccount
          ? "Branch Cash Vault"
          : `${t.fromAccount?.accountNumber?.name || "Sender"} (${t.fromAccount?.assignedAccountNumber || t.fromAccount?._id || "—"})`;
        const toLabel = `${t.toAccount?.accountNumber?.name || t.targetUser?.name || "Receiver"} (${t.toAccount?.assignedAccountNumber || t.toAccount?._id || "—"})`;
        const ref = t.transactionId || t._id;
        return `
          <tr class="hover:bg-surface-container-low/50 border-b border-outline-variant/40 last:border-0">
            <td class="py-3.5 px-4 font-mono-tabular text-xs font-semibold text-primary">${escapeHtml(ref)}</td>
            <td class="py-3.5 px-4">
              <span class="px-2 py-0.5 rounded text-[11px] font-semibold ${
                t.type === "DEPOSIT" ? "bg-secondary-container/60 text-on-secondary-container" : "bg-surface-container text-primary"
              }">${escapeHtml(t.type)}</span>
            </td>
            <td class="py-3.5 px-4 text-xs">
              <div class="font-medium text-on-surface">${escapeHtml(fromLabel)}</div>
              <div class="text-on-surface-variant">→ ${escapeHtml(toLabel)}</div>
              ${t.failureReason ? `<div class="text-error font-medium mt-0.5">${escapeHtml(t.failureReason)}</div>` : ""}
            </td>
            <td class="py-3.5 px-4 text-xs text-on-surface-variant">
              ${escapeHtml(t.initiatedBy?.name || "—")}
              ${t.initiatedBy?.role ? `<span class="block text-[10px] font-mono-tabular">${escapeHtml(t.initiatedBy.role)}</span>` : ""}
            </td>
            <td class="py-3.5 px-4 text-right font-mono-tabular text-sm font-bold text-on-surface">${escapeHtml(formatINR(t.amount))}</td>
            <td class="py-3.5 px-4 text-xs text-on-surface-variant whitespace-nowrap">${escapeHtml(formatDateTime(t.createdAt))}</td>
            <td class="py-3.5 px-4 text-center">${statusBadge(t.status)}</td>
          </tr>
        `;
      })
      .join("");

    const cards = list
      .map((t) => {
        const ref = t.transactionId || t._id;
        const toLabel = t.toAccount?.accountNumber?.name || t.targetUser?.name || "Customer";
        return `
          <div class="p-4 rounded-xl bg-white border border-outline-variant/60 shadow-sm space-y-2">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="text-xs font-mono-tabular font-bold text-primary truncate">${escapeHtml(ref)}</div>
                <div class="text-sm font-semibold text-on-surface truncate">${escapeHtml(t.type)} • ${escapeHtml(toLabel)}</div>
              </div>
              <div class="font-mono-tabular text-sm font-bold text-on-surface shrink-0">${escapeHtml(formatINR(t.amount))}</div>
            </div>
            ${t.failureReason ? `<div class="text-xs text-error font-medium">${escapeHtml(t.failureReason)}</div>` : ""}
            <div class="flex items-center justify-between text-[11px] text-on-surface-variant pt-1">
              <span>${escapeHtml(formatDateTime(t.createdAt))}</span>
              ${statusBadge(t.status)}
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
              <th class="py-3 px-4 rounded-l-lg">Transaction ID</th>
              <th class="py-3 px-4">Kind</th>
              <th class="py-3 px-4">From → To</th>
              <th class="py-3 px-4">Processed By</th>
              <th class="py-3 px-4 text-right">Amount</th>
              <th class="py-3 px-4">Date &amp; Time</th>
              <th class="py-3 px-4 rounded-r-lg text-center">Status</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div class="md:hidden space-y-3">${cards}</div>
    `;
  }

  function renderOverview() {
    const s = state.stats || {};
    const pendingUsers = state.users.filter((u) => u.account?.status === "PENDING");

    return `
      <!-- KPI Stat Cards -->
      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
        <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 shadow-sm">
          <div class="flex items-start justify-between">
            <div>
              <span class="text-xs font-label uppercase font-bold tracking-wider text-outline">Total Registered Users</span>
              <div class="text-3xl font-headline font-extrabold text-on-surface mt-1 font-mono-tabular">${escapeHtml(s.totalUsers ?? 0)}</div>
            </div>
            <div class="w-10 h-10 rounded-xl bg-primary-fixed text-primary flex items-center justify-center">
              <span class="material-symbols-outlined">group</span>
            </div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 shadow-sm">
          <div class="flex items-start justify-between">
            <div>
              <span class="text-xs font-label uppercase font-bold tracking-wider text-outline">Total Bank Accounts</span>
              <div class="text-3xl font-headline font-extrabold text-on-surface mt-1 font-mono-tabular">${escapeHtml(s.totalAccounts ?? 0)}</div>
              <div class="text-xs text-on-surface-variant mt-1">
                Active: <strong class="text-secondary">${escapeHtml(s.activeAccounts ?? 0)}</strong> • Pending: <strong class="text-amber-600">${escapeHtml(s.pendingRequests ?? 0)}</strong>
              </div>
            </div>
            <div class="w-10 h-10 rounded-xl bg-surface-container text-primary flex items-center justify-center">
              <span class="material-symbols-outlined">account_balance_wallet</span>
            </div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 shadow-sm">
          <div class="flex items-start justify-between">
            <div>
              <span class="text-xs font-label uppercase font-bold tracking-wider text-outline">Total Cash Deposits</span>
              <div class="text-2xl font-headline font-extrabold text-secondary mt-1 font-mono-tabular">${escapeHtml(formatINR(s.totalDepositsAmount ?? 0))}</div>
              <div class="text-xs text-on-surface-variant mt-1">${escapeHtml(s.totalDepositsCount ?? 0)} counter deposits</div>
            </div>
            <div class="w-10 h-10 rounded-xl bg-secondary-container/60 text-secondary flex items-center justify-center">
              <span class="material-symbols-outlined">payments</span>
            </div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 shadow-sm">
          <div class="flex items-start justify-between">
            <div>
              <span class="text-xs font-label uppercase font-bold tracking-wider text-outline">Successful Transactions</span>
              <div class="text-3xl font-headline font-extrabold text-on-surface mt-1 font-mono-tabular">${escapeHtml(s.successfulTransactions ?? 0)}</div>
              <div class="text-xs text-error font-semibold mt-1">Failed: ${escapeHtml(s.failedTransactions ?? 0)}</div>
            </div>
            <div class="w-10 h-10 rounded-xl bg-secondary-container/50 text-secondary flex items-center justify-center">
              <span class="material-symbols-outlined">done_all</span>
            </div>
          </div>
        </div>
      </div>

      ${
        pendingUsers.length
          ? `
            <div class="bg-amber-50 border border-amber-200 rounded-2xl p-5 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class="font-headline font-bold text-base text-amber-950">Pending Account Opening Approvals (${pendingUsers.length})</h2>
                <button data-goto-aview="approvals" type="button" class="goto-aview text-xs font-semibold text-primary hover:underline">Review All →</button>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                ${pendingUsers
                  .slice(0, 4)
                  .map(
                    (item) => `
                    <div class="bg-white p-3.5 rounded-xl border border-amber-200 flex items-center justify-between gap-3">
                      <div class="min-w-0">
                        <div class="font-semibold text-sm text-on-surface truncate">${escapeHtml(item.user.name)}</div>
                        <div class="text-xs font-mono-tabular text-on-surface-variant truncate">${escapeHtml(item.user._id)}</div>
                      </div>
                      <button data-approve-uid="${escapeHtml(item.user._id)}" type="button" class="open-provision-btn px-3 py-1.5 rounded-lg bg-primary-container text-white text-xs font-semibold shrink-0">
                        Review &amp; Approve
                      </button>
                    </div>
                  `
                  )
                  .join("")}
              </div>
            </div>
          `
          : ""
      }

      <!-- Recent Transactions -->
      <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 sm:p-6 shadow-sm space-y-4">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h2 class="font-headline font-bold text-lg text-on-surface">Recent Bank Transactions</h2>
            <p class="text-xs text-on-surface-variant">Latest transfers and staff-verified cash deposits</p>
          </div>
          <button data-goto-aview="transactions" type="button" class="goto-aview text-xs sm:text-sm font-semibold text-primary-container hover:underline">View All →</button>
        </div>
        ${renderAdminTransactionsList(state.recentTransactions, "No bank transactions recorded yet.")}
      </div>
    `;
  }

  function getFilteredUsers(forcePendingOnly = false) {
    const q = state.userSearch.trim().toLowerCase();
    return state.users.filter((item) => {
      const status = item.account ? item.account.status : "NO_ACCOUNT";
      if (forcePendingOnly && status !== "PENDING") return false;
      if (!forcePendingOnly && state.userStatusFilter !== "ALL") {
        if (state.userStatusFilter !== status) return false;
      }
      if (!q) return true;
      const hay = [
        item.user._id,
        item.user.name,
        item.user.email,
        item.account?._id,
        item.account?.assignedAccountNumber,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }

  function renderUserDirectory(approvalsMode = false) {
    const list = getFilteredUsers(approvalsMode);

    const statusTabs = approvalsMode
      ? ""
      : `
        <div class="flex flex-wrap gap-2">
          ${[
            { id: "ALL", label: "All Users" },
            { id: "PENDING", label: "Pending Approval" },
            { id: "ACTIVE", label: "Active Accounts" },
            { id: "NO_ACCOUNT", label: "No Account" },
            { id: "FROZEN", label: "Frozen" },
          ]
            .map(
              (t) => `
              <button data-ufilter="${t.id}" type="button" class="ufilter-btn px-3.5 py-1.5 rounded-full text-xs font-semibold ${
                state.userStatusFilter === t.id
                  ? "bg-primary-container text-white"
                  : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
              }">${t.label}</button>
            `
            )
            .join("")}
        </div>
      `;

    const desktopRows = list
      .map((item) => {
        const u = item.user;
        const a = item.account;
        const acctNo = a?.assignedAccountNumber || (a ? "Not Assigned" : "—");
        const statusEl = a ? statusBadge(a.status) : `<span class="text-xs text-outline font-medium">No Account</span>`;
        let actions = "";
        if (!a || a.status === "REJECTED") {
          actions = `<button data-approve-uid="${escapeHtml(u._id)}" type="button" class="open-provision-btn px-3 py-1.5 rounded-lg bg-primary-container hover:bg-primary text-white text-xs font-semibold">Create Account</button>`;
        } else if (a.status === "PENDING") {
          actions = `<button data-approve-uid="${escapeHtml(u._id)}" type="button" class="open-provision-btn px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold">Approve / Reject</button>`;
        } else {
          actions = `
            <div class="flex items-center justify-end gap-1.5">
              ${
                a.status === "ACTIVE"
                  ? `<button data-deposit-uid="${escapeHtml(u._id)}" type="button" class="quick-deposit-btn px-3 py-1.5 rounded-lg bg-secondary hover:opacity-90 text-white text-xs font-semibold">Deposit Cash</button>`
                  : ""
              }
              <button data-status-aid="${escapeHtml(a._id)}" data-next-status="${
            a.status === "ACTIVE" ? "FROZEN" : "ACTIVE"
          }" type="button" class="toggle-acct-status-btn px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold">
                ${a.status === "ACTIVE" ? "Freeze" : "Activate"}
              </button>
            </div>
          `;
        }

        return `
          <tr class="hover:bg-surface-container-low/50 border-b border-outline-variant/40 last:border-0">
            <td class="py-3.5 px-4">
              <div class="font-semibold text-sm text-on-surface">${escapeHtml(u.name)}</div>
              <div class="text-xs text-on-surface-variant">${escapeHtml(u.email)}</div>
              <button data-copy="${escapeHtml(u._id)}" data-copy-msg="User ID copied" type="button" class="copy-btn text-[11px] font-mono-tabular text-primary hover:underline mt-0.5">
                UID: ${escapeHtml(u._id)}
              </button>
            </td>
            <td class="py-3.5 px-4 font-mono-tabular text-xs">
              <div class="font-bold text-on-surface">${escapeHtml(acctNo)}</div>
              ${a ? `<div class="text-[11px] text-outline">AID: ${escapeHtml(a._id)}</div>` : ""}
            </td>
            <td class="py-3.5 px-4">${statusEl}</td>
            <td class="py-3.5 px-4 text-right font-mono-tabular text-sm font-bold text-on-surface">${escapeHtml(formatINR(item.balance))}</td>
            <td class="py-3.5 px-4 text-right">${actions}</td>
          </tr>
        `;
      })
      .join("");

    const mobileCards = list
      .map((item) => {
        const u = item.user;
        const a = item.account;
        const acctNo = a?.assignedAccountNumber || (a ? "Not Assigned" : "No Account");
        return `
          <div class="p-4 rounded-xl bg-white border border-outline-variant/60 shadow-sm space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="font-semibold text-sm text-on-surface truncate">${escapeHtml(u.name)}</div>
                <div class="text-xs text-on-surface-variant truncate">${escapeHtml(u.email)}</div>
                <div class="text-[11px] font-mono-tabular text-primary truncate">UID: ${escapeHtml(u._id)}</div>
              </div>
              ${a ? statusBadge(a.status) : `<span class="text-xs text-outline">No Account</span>`}
            </div>
            <div class="flex items-center justify-between text-xs bg-surface-container-low p-2.5 rounded-lg">
              <span class="font-mono-tabular font-semibold">${escapeHtml(acctNo)}</span>
              <span class="font-mono-tabular font-bold text-primary">${escapeHtml(formatINR(item.balance))}</span>
            </div>
            <div class="flex flex-wrap gap-2">
              ${
                !a || a.status === "REJECTED"
                  ? `<button data-approve-uid="${escapeHtml(u._id)}" type="button" class="open-provision-btn flex-1 py-2 px-3 rounded-lg bg-primary-container text-white text-xs font-semibold">Create Account</button>`
                  : a.status === "PENDING"
                  ? `<button data-approve-uid="${escapeHtml(u._id)}" type="button" class="open-provision-btn flex-1 py-2 px-3 rounded-lg bg-amber-600 text-white text-xs font-semibold">Review &amp; Approve</button>`
                  : `
                    ${
                      a.status === "ACTIVE"
                        ? `<button data-deposit-uid="${escapeHtml(u._id)}" type="button" class="quick-deposit-btn flex-1 py-2 px-3 rounded-lg bg-secondary text-white text-xs font-semibold">Deposit Cash</button>`
                        : ""
                    }
                    <button data-status-aid="${escapeHtml(a._id)}" data-next-status="${
                      a.status === "ACTIVE" ? "FROZEN" : "ACTIVE"
                    }" type="button" class="toggle-acct-status-btn py-2 px-3 rounded-lg bg-surface-container text-xs font-semibold">
                      ${a.status === "ACTIVE" ? "Freeze" : "Activate"}
                    </button>
                  `
              }
            </div>
          </div>
        `;
      })
      .join("");

    return `
      <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 sm:p-6 shadow-sm space-y-5">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 class="font-headline font-bold text-lg text-on-surface">
              ${approvalsMode ? "Bank Account Creation & Approvals Queue" : "Customer Directory & Account Control"}
            </h2>
            <p class="text-xs text-on-surface-variant">
              ${
                approvalsMode
                  ? "Review pending requests, fill bank parameters, and assign unique account numbers."
                  : "Search customers by User ID, Account ID, Account Number, or Name."
              }
            </p>
          </div>
          <div class="relative w-full lg:w-80">
            <span class="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-outline">search</span>
            <input
              id="admin-user-search"
              type="text"
              value="${escapeHtml(state.userSearch)}"
              placeholder="Search User ID, Account ID, Account No, Name..."
              class="w-full pl-9 pr-3.5 py-2 rounded-xl bg-surface border border-outline-variant text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary-container/30"
            />
          </div>
        </div>

        ${statusTabs}

        ${
          list.length
            ? `
              <div class="hidden md:block overflow-x-auto">
                <table class="w-full text-left border-collapse">
                  <thead>
                    <tr class="bg-surface-container-low text-on-surface-variant text-[11px] font-label uppercase tracking-wider">
                      <th class="py-3 px-4 rounded-l-lg">Customer &amp; User ID</th>
                      <th class="py-3 px-4">Account Number / ID</th>
                      <th class="py-3 px-4">Status</th>
                      <th class="py-3 px-4 text-right">Balance</th>
                      <th class="py-3 px-4 rounded-r-lg text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>${desktopRows}</tbody>
                </table>
              </div>
              <div class="md:hidden space-y-3">${mobileCards}</div>
            `
            : `<div class="p-8 text-center text-sm text-on-surface-variant bg-surface-container-low/50 rounded-xl border border-dashed border-outline-variant">No matching customers found.</div>`
        }
      </div>
    `;
  }

  function renderManualDeposit() {
    const target = state.depositTarget;
    const receipt = state.lastDepositReceipt;

    return `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div class="lg:col-span-7 space-y-6">
          <!-- Step 1: Search Customer by ID -->
          <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 sm:p-6 shadow-sm space-y-4">
            <div class="flex items-center gap-2.5">
              <span class="w-7 h-7 rounded-lg bg-surface-container text-primary font-mono-tabular text-xs font-bold flex items-center justify-center">01</span>
              <h2 class="font-headline font-bold text-base text-on-surface">Lookup Customer Account</h2>
            </div>

            <form id="deposit-lookup-form" class="flex flex-col sm:flex-row gap-2.5">
              <input
                id="deposit-lookup-input"
                type="text"
                required
                value="${escapeHtml(target?.account?.assignedAccountNumber || target?.user?._id || "")}"
                placeholder="Enter User ID, Account ID, or Account Number..."
                class="flex-1 px-3.5 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
              <button type="submit" class="px-5 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-white text-sm font-semibold shrink-0">
                Search Customer
              </button>
            </form>

            ${
              target
                ? `
                  <div class="p-4 rounded-xl bg-surface-container-low border border-outline-variant/70 space-y-2 text-xs sm:text-sm">
                    <div class="flex items-center justify-between gap-2">
                      <div>
                        <div class="font-headline font-bold text-base text-on-surface">${escapeHtml(target.user.name)}</div>
                        <div class="text-xs text-on-surface-variant">${escapeHtml(target.user.email)}</div>
                      </div>
                      ${target.account ? statusBadge(target.account.status) : statusBadge("PENDING")}
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 text-xs">
                      <div><span class="text-outline block">User ID</span><span class="font-mono-tabular font-semibold break-all">${escapeHtml(target.user._id)}</span></div>
                      <div><span class="text-outline block">Account Number</span><span class="font-mono-tabular font-bold text-primary">${escapeHtml(target.account?.assignedAccountNumber || "No Account")}</span></div>
                      <div><span class="text-outline block">Account ID</span><span class="font-mono-tabular break-all">${escapeHtml(target.account?._id || "—")}</span></div>
                      <div><span class="text-outline block">Current Balance</span><span class="font-mono-tabular font-bold text-secondary text-sm">${escapeHtml(formatINR(target.balance))}</span></div>
                    </div>
                  </div>
                `
                : `<p class="text-xs text-on-surface-variant">Search for a registered customer to verify their account status before accepting cash.</p>`
            }
          </div>

          <!-- Step 2: Enter Cash Deposit Amount & Confirm -->
          <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 sm:p-6 shadow-sm space-y-4">
            <div class="flex items-center gap-2.5">
              <span class="w-7 h-7 rounded-lg bg-surface-container text-primary font-mono-tabular text-xs font-bold flex items-center justify-center">02</span>
              <h2 class="font-headline font-bold text-base text-on-surface">Counter Cash Deposit Form</h2>
            </div>

            <form id="manual-deposit-form" class="space-y-4">
              <div>
                <label for="deposit-amount" class="block text-xs font-semibold text-on-surface-variant uppercase mb-1.5">Cash Amount Received (INR ₹)</label>
                <div class="relative">
                  <span class="absolute left-4 top-1/2 -translate-y-1/2 font-mono-tabular text-xl font-bold text-secondary">₹</span>
                  <input
                    id="deposit-amount"
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    placeholder="0.00"
                    class="w-full pl-9 pr-4 py-3 rounded-xl bg-surface border border-outline-variant font-mono-tabular text-2xl font-bold text-on-surface"
                  />
                </div>
              </div>

              <div>
                <label for="deposit-note" class="block text-xs font-semibold text-on-surface-variant uppercase mb-1.5">Counter Note / Slip Number (Optional)</label>
                <input
                  id="deposit-note"
                  type="text"
                  maxlength="200"
                  placeholder="Branch Counter Cash Deposit"
                  class="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm"
                />
              </div>

              <label class="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer text-xs sm:text-sm text-amber-950">
                <input id="deposit-cash-confirm" type="checkbox" required class="mt-0.5 w-4 h-4 accent-primary" />
                <span>
                  <strong>Physical Cash Confirmation:</strong> I confirm that physical cash of this exact amount has been counted and received from the customer at the bank counter.
                </span>
              </label>

              <button
                id="submit-deposit-btn"
                type="submit"
                ${!target || !target.account || target.account.status !== "ACTIVE" ? "disabled" : ""}
                class="w-full py-3 px-4 rounded-xl bg-secondary hover:opacity-95 text-white font-headline font-semibold text-sm shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Credit Account &amp; Generate Receipt
              </button>
            </form>
          </div>
        </div>

        <!-- Deposit Receipt Panel -->
        <div class="lg:col-span-5 space-y-5">
          ${
            receipt
              ? `
                <div class="bg-white rounded-2xl border-2 border-secondary/40 p-6 shadow-sm space-y-4">
                  <div class="flex items-center gap-3">
                    <div class="w-11 h-11 rounded-full bg-secondary-container text-secondary flex items-center justify-center shrink-0">
                      <span class="material-symbols-outlined text-[26px]">verified</span>
                    </div>
                    <div>
                      <h3 class="font-headline font-bold text-base text-on-surface">Cash Deposit Completed</h3>
                      <p class="text-xs text-on-surface-variant">${escapeHtml(formatDateTime(receipt.transaction.createdAt))}</p>
                    </div>
                  </div>

                  <div class="font-mono-tabular text-3xl font-extrabold text-secondary">+${escapeHtml(formatINR(receipt.transaction.amount))}</div>

                  <div class="bg-surface-container-low rounded-xl p-4 space-y-2 text-xs">
                    <div class="flex justify-between gap-2"><span class="text-outline">Transaction ID</span><span class="font-mono-tabular font-bold text-primary">${escapeHtml(receipt.transaction.transactionId)}</span></div>
                    <div class="flex justify-between gap-2"><span class="text-outline">User ID</span><span class="font-mono-tabular">${escapeHtml(receipt.transaction.targetUser)}</span></div>
                    <div class="flex justify-between gap-2"><span class="text-outline">Account ID</span><span class="font-mono-tabular">${escapeHtml(receipt.transaction.toAccount)}</span></div>
                    <div class="flex justify-between gap-2"><span class="text-outline">Processed By Staff ID</span><span class="font-mono-tabular">${escapeHtml(receipt.transaction.initiatedBy)}</span></div>
                    <div class="flex justify-between gap-2"><span class="text-outline">Updated Customer Balance</span><span class="font-mono-tabular font-bold text-on-surface">${escapeHtml(formatINR(receipt.balance))}</span></div>
                    <div class="flex justify-between gap-2"><span class="text-outline">Status</span>${statusBadge(receipt.transaction.status)}</div>
                  </div>
                </div>
              `
              : `
                <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 shadow-sm space-y-2.5">
                  <h3 class="font-headline font-bold text-sm text-on-surface">Audit Compliance</h3>
                  <p class="text-xs text-on-surface-variant leading-relaxed">
                    Every branch cash deposit records the customer User ID, Account ID, deposit amount, your Staff ID, a unique transaction reference ID, timestamp, and status inside an atomic database transaction.
                  </p>
                </div>
              `
          }
        </div>
      </div>
    `;
  }

  function renderAllTransactions(failedOnly = false) {
    const q = state.txnSearch.trim().toLowerCase();
    const filtered = state.allTransactions.filter((t) => {
      if (failedOnly && t.status !== "FAILED") return false;
      if (!failedOnly && state.txnFilter !== "ALL") {
        if (state.txnFilter === "DEPOSIT" && t.type !== "DEPOSIT") return false;
        if (state.txnFilter === "TRANSFER" && t.type !== "TRANSFER") return false;
        if (
          ["COMPLETED", "PENDING", "FAILED"].includes(state.txnFilter) &&
          t.status !== state.txnFilter
        ) {
          return false;
        }
      }
      if (!q) return true;
      const hay = [
        t.transactionId,
        t._id,
        t.type,
        t.status,
        t.failureReason,
        t.fromAccount?.assignedAccountNumber,
        t.fromAccount?.accountNumber?.name,
        t.toAccount?.assignedAccountNumber,
        t.toAccount?.accountNumber?.name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });

    const filters = failedOnly
      ? ""
      : `
        <div class="flex flex-wrap gap-2">
          ${[
            { id: "ALL", label: "All" },
            { id: "COMPLETED", label: "Completed" },
            { id: "DEPOSIT", label: "Cash Deposits" },
            { id: "TRANSFER", label: "Transfers" },
            { id: "FAILED", label: "Failed" },
          ]
            .map(
              (f) => `
              <button data-tfilter="${f.id}" type="button" class="tfilter-btn px-3.5 py-1.5 rounded-full text-xs font-semibold ${
                state.txnFilter === f.id
                  ? "bg-primary-container text-white"
                  : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
              }">${f.label}</button>
            `
            )
            .join("")}
        </div>
      `;

    return `
      <div class="bg-white rounded-2xl border border-outline-variant/60 p-5 sm:p-6 shadow-sm space-y-5">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 class="font-headline font-bold text-lg text-on-surface">
              ${failedOnly ? "Failed Transactions Audit Log" : "Complete System Transaction Ledger"}
            </h2>
            <p class="text-xs text-on-surface-variant">
              ${
                failedOnly
                  ? "Rejected transfers and rolled-back attempts recorded with zero balance corruption"
                  : "All customer transfers, deposits, and transaction statuses across the bank"
              }
            </p>
          </div>
          <div class="relative w-full lg:w-72">
            <span class="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-outline">search</span>
            <input
              id="admin-txn-search"
              type="text"
              value="${escapeHtml(state.txnSearch)}"
              placeholder="Search Txn ID, account, name..."
              class="w-full pl-9 pr-3.5 py-2 rounded-xl bg-surface border border-outline-variant text-xs sm:text-sm"
            />
          </div>
        </div>
        ${filters}
        ${renderAdminTransactionsList(
          filtered,
          failedOnly ? "No failed transactions recorded." : "No transactions match your search."
        )}
      </div>
    `;
  }

  function renderAdminView() {
    if (state.currentView === "overview") {
      els.main.innerHTML = renderOverview();
    } else if (state.currentView === "users") {
      els.main.innerHTML = renderUserDirectory(false);
    } else if (state.currentView === "approvals") {
      els.main.innerHTML = renderUserDirectory(true);
    } else if (state.currentView === "deposit") {
      els.main.innerHTML = renderManualDeposit();
    } else if (state.currentView === "transactions") {
      els.main.innerHTML = renderAllTransactions(false);
    } else if (state.currentView === "failed") {
      els.main.innerHTML = renderAllTransactions(true);
    }
    bindAdminViewHandlers();
  }

  function bindAdminViewHandlers() {
    document.querySelectorAll(".goto-aview").forEach((btn) => {
      btn.addEventListener("click", () => setAdminView(btn.dataset.gotoAview));
    });

    document.querySelectorAll(".copy-btn").forEach((btn) => {
      btn.addEventListener("click", () =>
        copyToClipboard(btn.dataset.copy, btn.dataset.copyMsg)
      );
    });

    document.querySelectorAll(".ufilter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.userStatusFilter = btn.dataset.ufilter;
        renderAdminView();
      });
    });

    document.querySelectorAll(".tfilter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.txnFilter = btn.dataset.tfilter;
        renderAdminView();
      });
    });

    const userSearchEl = document.getElementById("admin-user-search");
    if (userSearchEl) {
      userSearchEl.addEventListener("input", (e) => {
        state.userSearch = e.target.value;
        renderAdminView();
        const fresh = document.getElementById("admin-user-search");
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(fresh.value.length, fresh.value.length);
        }
      });
    }

    const txnSearchEl = document.getElementById("admin-txn-search");
    if (txnSearchEl) {
      txnSearchEl.addEventListener("input", (e) => {
        state.txnSearch = e.target.value;
        renderAdminView();
        const fresh = document.getElementById("admin-txn-search");
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(fresh.value.length, fresh.value.length);
        }
      });
    }

    document.querySelectorAll(".open-provision-btn").forEach((btn) => {
      btn.addEventListener("click", () => openProvisionModal(btn.dataset.approveUid));
    });

    document.querySelectorAll(".quick-deposit-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const uid = btn.dataset.depositUid;
        await lookupCustomerForDeposit(uid);
        setAdminView("deposit");
      });
    });

    document.querySelectorAll(".toggle-acct-status-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          const res = await apiFetch(
            `/api/admin/accounts/${encodeURIComponent(btn.dataset.statusAid)}/status`,
            {
              method: "PATCH",
              body: JSON.stringify({ status: btn.dataset.nextStatus }),
            }
          );
          showToast(res.message);
          await refreshAllAdminData();
          renderAdminView();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    const depLookupForm = document.getElementById("deposit-lookup-form");
    if (depLookupForm) {
      depLookupForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const val = document.getElementById("deposit-lookup-input").value.trim();
        if (val) {
          await lookupCustomerForDeposit(val);
          renderAdminView();
        }
      });
    }

    const depForm = document.getElementById("manual-deposit-form");
    if (depForm) {
      depForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!state.depositTarget?.account) return;
        const amount = Number(document.getElementById("deposit-amount").value);
        const note = document.getElementById("deposit-note").value.trim();
        const cashConfirmed = document.getElementById("deposit-cash-confirm").checked;
        const btn = document.getElementById("submit-deposit-btn");
        btn.disabled = true;

        try {
          const res = await apiFetch("/api/admin/deposits", {
            method: "POST",
            body: JSON.stringify({
              toAccount: state.depositTarget.account._id,
              amount,
              note,
              cashConfirmed,
              idempotencyKey: generateIdempotencyKey("DEP"),
            }),
          });
          state.lastDepositReceipt = res;
          state.depositTarget.balance = res.balance;
          showToast(res.message);
          await refreshAllAdminData();
          renderAdminView();
        } catch (err) {
          showToast(err.message, "error");
        } finally {
          btn.disabled = false;
        }
      });
    }
  }

  async function lookupCustomerForDeposit(identifier) {
    state.lastDepositReceipt = null;
    try {
      const res = await apiFetch(`/api/admin/users/${encodeURIComponent(identifier)}`);
      state.depositTarget = res;
      showToast(`Loaded customer: ${res.user.name}`);
    } catch (err) {
      state.depositTarget = null;
      showToast(err.message, "error");
    }
  }

  function openProvisionModal(userId) {
    const item = state.users.find((x) => x.user._id === userId);
    if (!item) return;
    state.modalTarget = item;
    const isPending = item.account && item.account.status === "PENDING";

    document.getElementById("account-modal-title").textContent = isPending
      ? "Review & Approve Account Request"
      : "Create & Approve Bank Account";
    document.getElementById("modal-customer-summary").innerHTML = `
      <div><strong>Customer:</strong> ${escapeHtml(item.user.name)} (${escapeHtml(item.user.email)})</div>
      <div class="font-mono-tabular"><strong>User ID:</strong> ${escapeHtml(item.user._id)}</div>
    `;
    document.getElementById("modal-acct-no").value = "";
    document.getElementById("modal-acct-type").value = item.account?.accountType || "SAVINGS";
    document.getElementById("modal-branch").value = item.account?.branch || "Main Branch";
    document.getElementById("modal-ifsc").value = item.account?.ifscCode || "NXBK0000101";
    document.getElementById("modal-reject-btn").classList.toggle("hidden", !isPending);
    document.getElementById("account-modal").classList.remove("hidden");
  }

  function closeProvisionModal() {
    document.getElementById("account-modal").classList.add("hidden");
    state.modalTarget = null;
  }

  document.getElementById("close-account-modal").addEventListener("click", closeProvisionModal);

  document.getElementById("account-provision-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.modalTarget) return;
    const assignedAccountNumber = document.getElementById("modal-acct-no").value.trim();
    const accountType = document.getElementById("modal-acct-type").value;
    const branch = document.getElementById("modal-branch").value.trim();
    const ifscCode = document.getElementById("modal-ifsc").value.trim();
    const isPending = state.modalTarget.account && state.modalTarget.account.status === "PENDING";

    try {
      const res = isPending
        ? await apiFetch(
            `/api/admin/accounts/${encodeURIComponent(state.modalTarget.account._id)}/approve`,
            {
              method: "PATCH",
              body: JSON.stringify({
                action: "APPROVE",
                assignedAccountNumber: assignedAccountNumber || undefined,
                accountType,
                branch,
                ifscCode,
              }),
            }
          )
        : await apiFetch("/api/admin/accounts", {
            method: "POST",
            body: JSON.stringify({
              userId: state.modalTarget.user._id,
              assignedAccountNumber: assignedAccountNumber || undefined,
              accountType,
              branch,
              ifscCode,
            }),
          });

      showToast(res.message);
      closeProvisionModal();
      await refreshAllAdminData();
      renderAdminView();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  document.getElementById("modal-reject-btn").addEventListener("click", async () => {
    if (!state.modalTarget?.account) return;
    try {
      const res = await apiFetch(
        `/api/admin/accounts/${encodeURIComponent(state.modalTarget.account._id)}/approve`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action: "REJECT",
            rejectionReason: "Rejected during staff review",
          }),
        }
      );
      showToast(res.message);
      closeProvisionModal();
      await refreshAllAdminData();
      renderAdminView();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  document.getElementById("admin-login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("admin-login-btn");
    const errBox = document.getElementById("admin-login-error");
    errBox.classList.add("hidden");
    btn.disabled = true;

    try {
      const res = await apiFetch("/api/auth/admin/login", {
        method: "POST",
        body: JSON.stringify({
          email: document.getElementById("admin-email").value.trim(),
          password: document.getElementById("admin-password").value,
        }),
      });
      state.staff = res.user;
      state.currentView = "overview";
      await refreshAllAdminData();
      showAdminShell();
      showToast("Signed in to Staff Console");
    } catch (err) {
      document.getElementById("admin-login-error-msg").textContent = err.message;
      errBox.classList.remove("hidden");
    } finally {
      btn.disabled = false;
    }
  });

  document.querySelectorAll("[data-anav]").forEach((btn) => {
    btn.addEventListener("click", () => setAdminView(btn.dataset.anav));
  });

  document.getElementById("admin-refresh-btn").addEventListener("click", async () => {
    try {
      await refreshAllAdminData();
      renderAdminView();
      showToast("Staff console refreshed");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  async function logoutStaff() {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch (e) {}
    state.staff = null;
    state.currentView = "overview";
    document.getElementById("admin-password").value = "";
    window.history.pushState({}, "", "/admin");
    showAdminLogin();
  }

  window.addEventListener("popstate", () => {
    if (state.staff) {
      setAdminView(getAdminViewFromPath(), { pushUrl: false });
    }
  });

  document.getElementById("admin-logout-btn").addEventListener("click", logoutStaff);
  document.getElementById("admin-mobile-logout-btn").addEventListener("click", logoutStaff);

  initAdmin();
})();
