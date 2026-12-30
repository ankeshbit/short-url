const THEME_STORAGE_KEY = "linkly-theme";
const LINKS_STORAGE_KEY = "linkly-my-links";

const state = {
    offset: 0,
    limit: 10,
    hasMore: false,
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

function safeStorageGet(key) {
    try {
        return window.localStorage.getItem(key);
    } catch {
        return null;
    }
}

function safeStorageSet(key, value) {
    try {
        window.localStorage.setItem(key, value);
    } catch {
        // Ignore storage errors (private mode / blocked storage)
    }
}

function getMyLinkIds() {
    const raw = safeStorageGet(LINKS_STORAGE_KEY);
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((id) => typeof id === "string" && id.trim().length > 0);
    } catch {
        return [];
    }
}

function saveMyLinkIds(ids) {
    safeStorageSet(LINKS_STORAGE_KEY, JSON.stringify(ids));
}

function addMyLinkId(shortId) {
    const existing = getMyLinkIds().filter((id) => id !== shortId);
    existing.unshift(shortId);
    saveMyLinkIds(existing);
}

function removeMyLinkId(shortId) {
    const remaining = getMyLinkIds().filter((id) => id !== shortId);
    saveMyLinkIds(remaining);
    return remaining;
}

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
            (l.redirectURL && l.redirectURL.toLowerCase().includes(query))
    );

    els.linksTbody.textContent = "";
    els.linksEmpty.classList.toggle("hidden", filtered.length > 0);

    for (const item of filtered) {
        const tr = document.createElement("tr");
        tr.className = "hover:bg-light-surface-container-low/60 dark:hover:bg-[#1F1F26]/60";

        const tdShort = document.createElement("td");
        tdShort.className = "py-3 px-4 font-mono text-xs";
        if (item.missing) {
            const missingSpan = document.createElement("span");
            missingSpan.className = "text-light-on-surface-variant dark:text-[#A1A1AA] font-medium";
            missingSpan.textContent = item.shortId;
            tdShort.appendChild(missingSpan);
        } else {
            const shortLink = document.createElement("a");
            shortLink.setAttribute("href", item.shortUrl || "");
            shortLink.setAttribute("target", "_blank");
            shortLink.setAttribute("rel", "noopener");
            shortLink.className = "text-light-primary dark:text-[#BDC2FF] hover:underline font-medium";
            shortLink.textContent = item.shortId || "";
            tdShort.appendChild(shortLink);
        }

        const tdDest = document.createElement("td");
        tdDest.className = "py-3 px-4 max-w-xs truncate text-light-on-surface-variant dark:text-[#A1A1AA]";
        tdDest.setAttribute("title", item.redirectURL || "");
        tdDest.textContent = item.missing ? "Unavailable" : item.redirectURL || "";

        const tdClicks = document.createElement("td");
        tdClicks.className = "py-3 px-4 font-mono text-xs font-medium";
        tdClicks.textContent = item.missing ? "—" : String(item.totalClicks ?? 0);

        const tdStatus = document.createElement("td");
        tdStatus.className = "py-3 px-4";
        const statusBadge = document.createElement("span");
        const expired = Boolean(item.isExpired);
        statusBadge.className = `inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
            item.missing || expired
                ? "bg-light-error-container text-light-on-error-container"
                : "bg-success-container text-on-success-container"
        }`;
        statusBadge.textContent = item.missing ? "Not found" : expired ? "Expired" : "Active";
        tdStatus.appendChild(statusBadge);

        const tdActions = document.createElement("td");
        tdActions.className = "py-3 px-4 text-right space-x-1 whitespace-nowrap";

        if (!item.missing) {
            const copyBtn = document.createElement("button");
            copyBtn.type = "button";
            copyBtn.setAttribute("data-action", "copy");
            copyBtn.setAttribute("data-url", item.shortUrl || "");
            copyBtn.className = "px-2 py-1 rounded text-xs border border-light-outline-variant dark:border-[#2E2E38] hover:bg-light-surface-container-low dark:hover:bg-[#27272F]";
            copyBtn.textContent = "Copy";

            const analyticsBtn = document.createElement("button");
            analyticsBtn.type = "button";
            analyticsBtn.setAttribute("data-action", "analytics");
            analyticsBtn.setAttribute("data-id", item.shortId || "");
            analyticsBtn.className = "px-2 py-1 rounded text-xs border border-light-outline-variant dark:border-[#2E2E38] hover:bg-light-surface-container-low dark:hover:bg-[#27272F]";
            analyticsBtn.textContent = "Analytics";

            tdActions.appendChild(copyBtn);
            tdActions.appendChild(analyticsBtn);
        }

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.setAttribute("data-action", "remove");
        removeBtn.setAttribute("data-id", item.shortId || "");
        removeBtn.className = "px-2 py-1 rounded text-xs text-light-error border border-light-outline-variant dark:border-[#2E2E38] hover:bg-light-error-container/50";
        removeBtn.textContent = "Remove from my list";

        tdActions.appendChild(removeBtn);

        tr.appendChild(tdShort);
        tr.appendChild(tdDest);
        tr.appendChild(tdClicks);
        tr.appendChild(tdStatus);
        tr.appendChild(tdActions);
        els.linksTbody.appendChild(tr);
    }

    els.paginationInfo.textContent = `Showing ${filtered.length} link(s) (offset ${state.offset})`;
    els.prevPageBtn.disabled = state.offset === 0;
    els.nextPageBtn.disabled = !state.hasMore;
}

async function fetchLinkSummary(shortId) {
    try {
        const res = await fetch(`/url/analytics/${encodeURIComponent(shortId)}`);
        if (!res.ok) {
            return { shortId, missing: true };
        }
        const data = await res.json();
        return {
            shortId: data.shortId,
            shortUrl: `${window.location.origin}/${data.shortId}`,
            redirectURL: data.redirectURL,
            totalClicks: data.totalClicks,
            isExpired: data.isExpired,
            missing: false,
        };
    } catch {
        return { shortId, missing: true };
    }
}

async function loadLinks() {
    const allIds = getMyLinkIds();
    const pageIds = allIds.slice(state.offset, state.offset + state.limit);
    state.hasMore = state.offset + state.limit < allIds.length;

    if (pageIds.length === 0) {
        state.links = [];
        renderLinks();
        return;
    }

    try {
        state.links = await Promise.all(pageIds.map(fetchLinkSummary));
        renderLinks();
    } catch (err) {
        showToast(err.message || "Could not load your links");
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

        els.anVisitsList.textContent = "";
        if (!data.analytics || data.analytics.length === 0) {
            const emptyLi = document.createElement("li");
            emptyLi.className = "py-3 text-light-on-surface-variant dark:text-[#A1A1AA]";
            emptyLi.textContent = "No visits recorded yet.";
            els.anVisitsList.appendChild(emptyLi);
        } else {
            for (const v of data.analytics.slice(0, 50)) {
                const li = document.createElement("li");
                li.className = "py-2 flex items-center justify-between";
                const labelSpan = document.createElement("span");
                labelSpan.textContent = "Visit";
                const timeSpan = document.createElement("span");
                timeSpan.textContent = formatDate(v.timestamp);
                li.appendChild(labelSpan);
                li.appendChild(timeSpan);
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

        addMyLinkId(data.id);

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
    } else if (action === "remove") {
        const id = btn.dataset.id;
        const remaining = removeMyLinkId(id);
        if (state.offset > 0 && state.offset >= remaining.length) {
            state.offset = Math.max(0, state.offset - state.limit);
        }
        showToast(`Removed /${id} from my list`);
        await loadLinks();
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

function initTheme() {
    const saved = safeStorageGet(THEME_STORAGE_KEY);
    const prefersDark =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches;
    const useDark = saved ? saved === "dark" : prefersDark;
    document.documentElement.classList.toggle("dark", useDark);
}

els.themeToggle.addEventListener("click", () => {
    const isDark = document.documentElement.classList.toggle("dark");
    safeStorageSet(THEME_STORAGE_KEY, isDark ? "dark" : "light");
});

initTheme();
checkHealth();
loadLinks();
