import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
    getAuth,
    onAuthStateChanged,
    signOut,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { firebaseConfig } from "/firebase-config.js";

const THEME_STORAGE_KEY = "linkly-theme";

const state = {
    offset: 0,
    limit: 10,
    hasMore: false,
    searchQuery: "",
    links: [],
    activeShortId: null,
    currentUser: null,
    auth: null,
};

const els = {
    authLoading: document.getElementById("auth-loading"),
    userPanel: document.getElementById("user-panel"),
    userEmail: document.getElementById("user-email"),
    signOutBtn: document.getElementById("sign-out-btn"),

    navDashboard: document.getElementById("nav-dashboard"),
    navAnalytics: document.getElementById("nav-analytics"),
    navProfile: document.getElementById("nav-profile"),
    viewDashboard: document.getElementById("view-dashboard"),
    viewAnalytics: document.getElementById("view-analytics"),
    viewProfile: document.getElementById("view-profile"),
    profileAvatar: document.getElementById("profile-avatar"),
    profileInitial: document.getElementById("profile-initial"),
    profileName: document.getElementById("profile-name"),
    profileEmail: document.getElementById("profile-email"),
    profileUid: document.getElementById("profile-uid"),
    profileSignOutBtn: document.getElementById("profile-sign-out-btn"),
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
    linksLoading: document.getElementById("links-loading"),
    linksError: document.getElementById("links-error"),
    linksErrorMsg: document.getElementById("links-error-msg"),
    linksRetryBtn: document.getElementById("links-retry-btn"),
    linksEmpty: document.getElementById("links-empty"),
    paginationInfo: document.getElementById("pagination-info"),
    prevPageBtn: document.getElementById("prev-page-btn"),
    nextPageBtn: document.getElementById("next-page-btn"),

    analyticsLookupForm: document.getElementById("analytics-lookup-form"),
    analyticsIdInput: document.getElementById("analytics-id-input"),
    analyticsError: document.getElementById("analytics-error"),
    analyticsLoading: document.getElementById("analytics-loading"),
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
        // Ignore storage errors
    }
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

function normalizeInputUrl(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return "";

    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
        return trimmed;
    }

    if (/^[a-zA-Z0-9.-]+:\d{1,5}(?:[/?#]|$)/.test(trimmed)) {
        return `https://${trimmed}`;
    }

    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
        return trimmed;
    }

    return `https://${trimmed}`;
}

async function parseJsonResponse(res, fallbackMessage) {
    const contentType = res.headers.get("content-type") || "";
    const text = await res.text();
    let data = null;
    if (text && contentType.includes("application/json")) {
        try {
            data = JSON.parse(text);
        } catch {
            data = null;
        }
    }

    if (!res.ok) {
        if (data && typeof data.error === "string" && data.error) {
            throw new Error(data.error);
        }
        throw new Error(
            res.status >= 500
                ? `${fallbackMessage} (server returned ${res.status}). Please try again.`
                : `${fallbackMessage} (${res.status}).`
        );
    }

    if (data === null) {
        throw new Error("Received an unexpected response from the server.");
    }
    return data;
}

async function authFetch(url, options = {}) {
    if (!state.currentUser) {
        window.location.replace("/login");
        throw new Error("Not authenticated");
    }

    let token = await state.currentUser.getIdToken();
    let res = await fetch(url, {
        ...options,
        headers: {
            ...(options.headers || {}),
            Authorization: `Bearer ${token}`,
        },
    });

    if (res.status === 401) {
        token = await state.currentUser.getIdToken(true);
        res = await fetch(url, {
            ...options,
            headers: {
                ...(options.headers || {}),
                Authorization: `Bearer ${token}`,
            },
        });
    }

    if (res.status === 401) {
        throw new Error("Authentication rejected (401). Please sign out and sign in again.");
    }

    return res;
}

function switchView(view) {
    if (!state.currentUser) return;
    els.viewDashboard.classList.toggle("hidden", view !== "dashboard");
    els.viewAnalytics.classList.toggle("hidden", view !== "analytics");
    els.viewProfile.classList.toggle("hidden", view !== "profile");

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

    const navMap = [
        [els.navDashboard, view === "dashboard"],
        [els.navAnalytics, view === "analytics"],
        [els.navProfile, view === "profile"],
    ];

    for (const [btn, isActive] of navMap) {
        if (!btn) continue;
        for (const cls of activeClasses) btn.classList.toggle(cls, isActive);
        for (const cls of inactiveClasses) btn.classList.toggle(cls, !isActive);
    }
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
    els.linksTbody.textContent = "";
    els.linksError.classList.add("hidden");
    els.linksLoading.classList.add("hidden");

    const hasLinks = state.links.length > 0;
    els.linksEmpty.classList.toggle("hidden", hasLinks);
    if (!hasLinks) {
        els.linksEmpty.textContent = state.searchQuery
            ? "No links match your search."
            : "No links yet. Create your first short link above!";
    }

    for (const item of state.links) {
        const expired = item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now();
        const tr = document.createElement("tr");
        tr.className = "hover:bg-light-surface-container-low/60 dark:hover:bg-[#1F1F26]/60";

        const tdShort = document.createElement("td");
        tdShort.className = "py-3 px-4 font-mono text-xs";
        const shortLink = document.createElement("a");
        shortLink.setAttribute("href", item.shortUrl || "");
        shortLink.setAttribute("target", "_blank");
        shortLink.setAttribute("rel", "noopener");
        shortLink.className = "text-light-primary dark:text-[#BDC2FF] hover:underline font-medium";
        shortLink.textContent = item.shortId || "";
        tdShort.appendChild(shortLink);

        const tdDest = document.createElement("td");
        tdDest.className = "py-3 px-4 max-w-xs truncate text-light-on-surface-variant dark:text-[#A1A1AA]";
        tdDest.setAttribute("title", item.redirectURL || "");
        tdDest.textContent = item.redirectURL || "";

        const tdClicks = document.createElement("td");
        tdClicks.className = "py-3 px-4 font-mono text-xs font-medium";
        tdClicks.textContent = String(item.totalClicks ?? 0);

        const tdStatus = document.createElement("td");
        tdStatus.className = "py-3 px-4";
        const statusBadge = document.createElement("span");
        statusBadge.className = `inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
            expired
                ? "bg-light-error-container text-light-on-error-container"
                : "bg-success-container text-on-success-container"
        }`;
        statusBadge.textContent = expired ? "Expired" : "Active";
        tdStatus.appendChild(statusBadge);

        const tdActions = document.createElement("td");
        tdActions.className = "py-3 px-4 text-right space-x-1 whitespace-nowrap";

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

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.setAttribute("data-action", "delete");
        deleteBtn.setAttribute("data-id", item.shortId || "");
        deleteBtn.className = "px-2 py-1 rounded text-xs text-light-error border border-light-outline-variant dark:border-[#2E2E38] hover:bg-light-error-container/50";
        deleteBtn.textContent = "Delete";

        tdActions.appendChild(copyBtn);
        tdActions.appendChild(analyticsBtn);
        tdActions.appendChild(deleteBtn);

        tr.appendChild(tdShort);
        tr.appendChild(tdDest);
        tr.appendChild(tdClicks);
        tr.appendChild(tdStatus);
        tr.appendChild(tdActions);
        els.linksTbody.appendChild(tr);
    }

    const page = Math.floor(state.offset / state.limit) + 1;
    els.paginationInfo.textContent = `Page ${page} · ${state.links.length} link(s)`;
    els.prevPageBtn.disabled = state.offset === 0;
    els.nextPageBtn.disabled = !state.hasMore;
}

let latestLinksRequestId = 0;

async function loadLinks() {
    const requestId = ++latestLinksRequestId;
    els.linksTbody.textContent = "";
    els.linksEmpty.classList.add("hidden");
    els.linksError.classList.add("hidden");
    els.linksLoading.classList.remove("hidden");

    try {
        const params = new URLSearchParams({
            limit: String(state.limit + 1),
            offset: String(state.offset),
        });
        if (state.searchQuery) {
            params.set("q", state.searchQuery);
        }

        const res = await authFetch(`/url?${params.toString()}`);
        const data = await parseJsonResponse(res, "Couldn't load links");
        if (requestId !== latestLinksRequestId) return;

        const rawLinks = data.urls || [];
        state.hasMore = rawLinks.length > state.limit;
        state.links = rawLinks.slice(0, state.limit);
        renderLinks();
    } catch (err) {
        if (requestId !== latestLinksRequestId) return;
        els.linksLoading.classList.add("hidden");
        els.linksErrorMsg.textContent = err.message || "Couldn't load links.";
        els.linksError.classList.remove("hidden");
    }
}

async function loadAnalytics(shortId) {
    state.activeShortId = shortId;
    els.analyticsIdInput.value = shortId;
    els.analyticsError.classList.add("hidden");
    els.analyticsEmpty.classList.add("hidden");
    els.analyticsContent.classList.add("hidden");
    els.analyticsLoading.classList.remove("hidden");

    try {
        const res = await authFetch(`/url/analytics/${encodeURIComponent(shortId)}`);
        const data = await parseJsonResponse(res, "Failed to fetch analytics");

        els.analyticsLoading.classList.add("hidden");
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
        els.analyticsLoading.classList.add("hidden");
        els.analyticsContent.classList.add("hidden");
        els.analyticsError.textContent = err.message || "Failed to fetch analytics.";
        els.analyticsError.classList.remove("hidden");
    }
}

els.shortenForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.formError.classList.add("hidden");
    els.submitBtn.disabled = true;

    const normalizedUrl = normalizeInputUrl(els.inputUrl.value);
    const payload = { url: normalizedUrl };
    const customId = els.inputCustomId.value.trim();
    const expiresIn = els.inputExpires.value;
    if (customId) payload.customId = customId;
    if (expiresIn) payload.expiresIn = Number(expiresIn);

    try {
        const res = await authFetch("/url", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        const data = await parseJsonResponse(res, "Failed to shorten URL");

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
        els.formError.textContent = err.message || "Failed to shorten URL.";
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
        try {
            const res = await authFetch(`/url/${encodeURIComponent(id)}`, {
                method: "DELETE",
            });
            await parseJsonResponse(res, "Failed to delete link");
            showToast(`Deleted /${id}`);
            if (state.links.length === 1 && state.offset > 0) {
                state.offset = Math.max(0, state.offset - state.limit);
            }
            await loadLinks();
        } catch (err) {
            showToast(err.message || "Failed to delete link");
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
els.navProfile.addEventListener("click", () => switchView("profile"));

let searchTimer = null;
els.searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        state.searchQuery = els.searchInput.value.trim();
        state.offset = 0;
        loadLinks();
    }, 250);
});

els.refreshLinksBtn.addEventListener("click", loadLinks);
els.linksRetryBtn.addEventListener("click", loadLinks);

els.prevPageBtn.addEventListener("click", () => {
    state.offset = Math.max(0, state.offset - state.limit);
    loadLinks();
});
els.nextPageBtn.addEventListener("click", () => {
    state.offset += state.limit;
    loadLinks();
});

async function handleSignOut() {
    if (!state.auth) return;
    await signOut(state.auth);
    window.location.replace("/login");
}

els.signOutBtn.addEventListener("click", handleSignOut);
els.profileSignOutBtn.addEventListener("click", handleSignOut);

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

if (!firebaseConfig || !firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith("PASTE_")) {
    els.authLoading.textContent =
        "Firebase config is not set yet. Paste your firebaseConfig in public/firebase-config.js.";
} else {
    const firebaseApp = initializeApp(firebaseConfig);
    state.auth = getAuth(firebaseApp);

    onAuthStateChanged(state.auth, (user) => {
        if (!user) {
            window.location.replace("/login");
            return;
        }

        state.currentUser = user;
        els.userEmail.textContent = user.email || user.uid;
        els.profileName.textContent = user.displayName || "Google User";
        els.profileEmail.textContent = user.email || "";
        els.profileUid.textContent = user.uid;

        if (user.photoURL) {
            els.profileAvatar.setAttribute("src", user.photoURL);
            els.profileAvatar.classList.remove("hidden");
            els.profileInitial.classList.add("hidden");
        } else {
            const initial = (user.displayName || user.email || "U").charAt(0).toUpperCase();
            els.profileInitial.textContent = initial;
            els.profileInitial.classList.remove("hidden");
            els.profileAvatar.classList.add("hidden");
        }

        els.userPanel.classList.remove("hidden");
        els.authLoading.classList.add("hidden");
        els.viewDashboard.classList.remove("hidden");

        checkHealth();
        loadLinks();
    });
}
