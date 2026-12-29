const state = {
    offset: 0,
    limit: 10,
    links: [],
    activeShortId: null,
};

const els = {
    navDashboard: document.getElementById("nav-dashboard"),
    navAnalytics: document.getElementById("nav-analytics"),
    viewDashboard: document.getElementById("view-dashboard"),
    viewAnalytics: document.getElementById("view-analytics"),
    healthStatus: document.getElementById("health-status"),
    themeToggle: document.getElementById("theme-toggle"),
    toast: document.getElementById("toast"),

    shortenForm: document.getElementById("shorten-form"),
    inputUrl: document.getElementById("input-url"),
    inputCustomId: document.getElementById("input-custom-id"),
    inputExpires: document.getElementById("input-expires"),
    formError: document.getElementById("form-error"),
    submitBtn: document.getElementById("submit-btn"),

    createdCard: document.getElementById("created-card"),
    createdShortUrl: document.getElementById("created-short-url"),
    createdTargetUrl: document.getElementById("created-target-url"),
    createdCopyBtn: document.getElementById("created-copy-btn"),
    createdOpenBtn: document.getElementById("created-open-btn"),

    searchInput: document.getElementById("search-input"),
    refreshLinksBtn: document.getElementById("refresh-links-btn"),
    linksTbody: document.getElementById("links-tbody"),
    linksEmpty: document.getElementById("links-empty"),
    paginationInfo: document.getElementById("pagination-info"),
    prevPageBtn: document.getElementById("prev-page-btn"),
    nextPageBtn: document.getElementById("next-page-btn"),

    analyticsLookupForm: document.getElementById("analytics-lookup-form"),
    analyticsIdInput: document.getElementById("analytics-id-input"),
    analyticsError: document.getElementById("analytics-error"),
    analyticsEmpty: document.getElementById("analytics-empty"),
    analyticsContent: document.getElementById("analytics-content"),
    anShortId: document.getElementById("an-short-id"),
    anTargetUrl: document.getElementById("an-target-url"),
    anRefreshBtn: document.getElementById("an-refresh-btn"),
    anTotalClicks: document.getElementById("an-total-clicks"),
    anStatus: document.getElementById("an-status"),
    anCreated: document.getElementById("an-created"),
    anLastVisit: document.getElementById("an-last-visit"),
    anVisitsList: document.getElementById("an-visits-list"),
};

function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => els.toast.classList.add("hidden"), 2200);
}

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        showToast("Copied to clipboard");
    } catch {
        showToast("Copy failed");
    }
}

function formatDate(value) {
    if (!value) return "—";
    return new Date(value).toLocaleString();
}

function switchView(view) {
    const isDash = view === "dashboard";
    els.viewDashboard.classList.toggle("hidden", !isDash);
    els.viewAnalytics.classList.toggle("hidden", isDash);

    const activeClasses = [
        "bg-light-primary-container",
        "text-light-on-primary-container",
        "dark:bg-[#3B49DF]/20",
        "dark:text-[#BDC2FF]",
    ];
    const inactiveClasses = [
        "text-light-on-surface-variant",
        "dark:text-[#A1A1AA]",
    ];

    els.navDashboard.classList.toggle(activeClasses[0], isDash);
    els.navDashboard.classList.toggle(activeClasses[1], isDash);
    els.navDashboard.classList.toggle(activeClasses[2], isDash);
    els.navDashboard.classList.toggle(activeClasses[3], isDash);
    els.navDashboard.classList.toggle(inactiveClasses[0], !isDash);
    els.navDashboard.classList.toggle(inactiveClasses[1], !isDash);

    els.navAnalytics.classList.toggle(activeClasses[0], !isDash);
    els.navAnalytics.classList.toggle(activeClasses[1], !isDash);
    els.navAnalytics.classList.toggle(activeClasses[2], !isDash);
    els.navAnalytics.classList.toggle(activeClasses[3], !isDash);
    els.navAnalytics.classList.toggle(inactiveClasses[0], isDash);
    els.navAnalytics.classList.toggle(inactiveClasses[1], isDash);
}

async function checkHealth() {
    try {
        const res = await fetch("/health");
        const data = await res.json();
        const ok = res.ok && data.db === "connected";
        els.healthStatus.textContent = ok ? "Connected" : "Degraded";
        els.healthStatus.className = ok
            ? "font-medium text-success dark:text-[#86EFAC]"
            : "font-medium text-light-error";
    } catch {
        els.healthStatus.textContent = "Offline";
        els.healthStatus.className = "font-medium text-light-error";
    }
}

function renderLinks() {
    const query = els.searchInput.value.trim().toLowerCase();
    const filtered = state.links.filter(
        (l) =>
            !query ||
            l.shortId.toLowerCase().includes(query) ||
            l.redirectURL.toLowerCase().includes(query)
    );

    els.linksTbody.innerHTML = "";
    els.linksEmpty.classList.toggle("hidden", filtered.length > 0);

    for (const item of filtered) {
        const expired = item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now();
        const tr = document.createElement("tr");
        tr.className = "hover:bg-light-surface-container-low/60 dark:hover:bg-[#1F1F26]/60";

        tr.innerHTML = `
          <td class="py-3 px-4 font-mono text-xs">
            <a href="${item.shortUrl}" target="_blank" rel="noopener" class="text-light-primary dark:text-[#BDC2FF] hover:underline font-medium">${item.shortId}</a>
          </td>
          <td class="py-3 px-4 max-w-xs truncate text-light-on-surface-variant dark:text-[#A1A1AA]" title="${item.redirectURL}">
            ${item.redirectURL}
          </td>
          <td class="py-3 px-4 font-mono text-xs font-medium">${item.totalClicks}</td>
          <td class="py-3 px-4">
            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                expired
                    ? "bg-light-error-container text-light-on-error-container"
                    : "bg-success-container text-on-success-container"
            }">${expired ? "Expired" : "Active"}</span>
          </td>
          <td class="py-3 px-4 text-right space-x-1 whitespace-nowrap">
            <button data-action="copy" data-url="${item.shortUrl}" class="px-2 py-1 rounded text-xs border border-light-outline-variant dark:border-[#2E2E38] hover:bg-light-surface-container-low dark:hover:bg-[#27272F]">Copy</button>
            <button data-action="analytics" data-id="${item.shortId}" class="px-2 py-1 rounded text-xs border border-light-outline-variant dark:border-[#2E2E38] hover:bg-light-surface-container-low dark:hover:bg-[#27272F]">Analytics</button>
            <button data-action="delete" data-id="${item.shortId}" class="px-2 py-1 rounded text-xs text-light-error border border-light-outline-variant dark:border-[#2E2E38] hover:bg-light-error-container/50">Delete</button>
          </td>
        `;
        els.linksTbody.appendChild(tr);
    }

    els.paginationInfo.textContent = `Showing ${filtered.length} link(s) (offset ${state.offset})`;
    els.prevPageBtn.disabled = state.offset === 0;
    els.nextPageBtn.disabled = state.links.length < state.limit;
}

async function loadLinks() {
    try {
        const res = await fetch(`/url?limit=${state.limit}&offset=${state.offset}`);
        if (!res.ok) throw new Error("Failed to load links");
        const data = await res.json();
        state.links = data.urls || [];
        renderLinks();
    } catch (err) {
        showToast(err.message || "Could not fetch links");
    }
}

async function loadAnalytics(shortId) {
    state.activeShortId = shortId;
    els.analyticsIdInput.value = shortId;
    els.analyticsError.classList.add("hidden");
    els.analyticsEmpty.classList.add("hidden");

    try {
        const res = await fetch(`/url/analytics/${encodeURIComponent(shortId)}`);
        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || "Failed to fetch analytics");
        }

        els.analyticsContent.classList.remove("hidden");
        els.anShortId.textContent = `/${data.shortId}`;
        els.anTargetUrl.textContent = data.redirectURL;
        els.anTargetUrl.href = data.redirectURL;
        els.anTotalClicks.textContent = String(data.totalClicks);
        els.anStatus.textContent = data.isExpired ? "Expired" : "Active";
        els.anStatus.className = data.isExpired
            ? "text-lg font-semibold mt-1 text-light-error"
            : "text-lg font-semibold mt-1 text-success dark:text-[#86EFAC]";
        els.anCreated.textContent = formatDate(data.createdAt);
        els.anLastVisit.textContent = formatDate(data.lastVisitedAt);

        els.anVisitsList.innerHTML = "";
        if (!data.analytics || data.analytics.length === 0) {
            els.anVisitsList.innerHTML = `<li class="py-3 text-light-on-surface-variant dark:text-[#A1A1AA]">No visits recorded yet.</li>`;
        } else {
            for (const v of data.analytics.slice(0, 50)) {
                const li = document.createElement("li");
                li.className = "py-2 flex items-center justify-between";
                li.innerHTML = `<span>Visit</span><span>${formatDate(v.timestamp)}</span>`;
                els.anVisitsList.appendChild(li);
            }
        }
    } catch (err) {
        els.analyticsContent.classList.add("hidden");
        els.analyticsError.textContent = err.message;
        els.analyticsError.classList.remove("hidden");
    }
}

els.shortenForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.formError.classList.add("hidden");
    els.submitBtn.disabled = true;

    const payload = { url: els.inputUrl.value.trim() };
    const customId = els.inputCustomId.value.trim();
    const expiresIn = els.inputExpires.value;
    if (customId) payload.customId = customId;
    if (expiresIn) payload.expiresIn = Number(expiresIn);

    try {
        const res = await fetch("/url", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || "Failed to shorten URL");
        }

        els.createdCard.classList.remove("hidden");
        els.createdShortUrl.textContent = data.shortUrl;
        els.createdShortUrl.href = data.shortUrl;
        els.createdOpenBtn.href = data.shortUrl;
        els.createdTargetUrl.textContent = `Redirects to: ${data.redirectURL}`;
        els.createdCopyBtn.onclick = () => copyText(data.shortUrl);

        els.shortenForm.reset();
        state.offset = 0;
        await loadLinks();
        showToast("Short URL created");
    } catch (err) {
        els.formError.textContent = err.message;
        els.formError.classList.remove("hidden");
    } finally {
        els.submitBtn.disabled = false;
    }
});

els.linksTbody.addEventListener("click", async (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;

    const action = btn.dataset.action;
    if (action === "copy") {
        await copyText(btn.dataset.url);
    } else if (action === "analytics") {
        switchView("analytics");
        await loadAnalytics(btn.dataset.id);
    } else if (action === "delete") {
        const id = btn.dataset.id;
        if (!confirm(`Delete short link /${id}?`)) return;
        const res = await fetch(`/url/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (res.ok) {
            showToast(`Deleted /${id}`);
            await loadLinks();
        } else {
            showToast("Failed to delete link");
        }
    }
});

els.analyticsLookupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = els.analyticsIdInput.value.trim();
    if (id) await loadAnalytics(id);
});

els.anRefreshBtn.addEventListener("click", () => {
    if (state.activeShortId) loadAnalytics(state.activeShortId);
});

els.navDashboard.addEventListener("click", () => switchView("dashboard"));
els.navAnalytics.addEventListener("click", () => switchView("analytics"));
els.searchInput.addEventListener("input", renderLinks);
els.refreshLinksBtn.addEventListener("click", loadLinks);

els.prevPageBtn.addEventListener("click", () => {
    state.offset = Math.max(0, state.offset - state.limit);
    loadLinks();
});
els.nextPageBtn.addEventListener("click", () => {
    state.offset += state.limit;
    loadLinks();
});

els.themeToggle.addEventListener("click", () => {
    document.documentElement.classList.toggle("dark");
});

checkHealth();
loadLinks();
