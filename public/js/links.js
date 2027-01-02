import { createShortUrl, deleteShortUrl, fetchLinks } from "/js/api.js";

function normalizeInputUrl(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return "";

    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
        return trimmed;
    }

    // Prepend https:// for host:port inputs (e.g. localhost:3000) while leaving other schemes (mailto:, javascript:) for server validation.
    if (/^[a-zA-Z0-9.-]+:\d{1,5}(?:[/?#]|$)/.test(trimmed)) {
        return `https://${trimmed}`;
    }

    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
        return trimmed;
    }

    return `https://${trimmed}`;
}

export function initLinks({ showToast, copyText, onOpenAnalytics, onOpenQr }) {
    const state = {
        offset: 0,
        limit: 10,
        hasMore: false,
        searchQuery: "",
        links: [],
        latestRequestId: 0,
    };

    const els = {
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
        createdQrBtn: document.getElementById("created-qr-btn"),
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
    };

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

            const qrBtn = document.createElement("button");
            qrBtn.type = "button";
            qrBtn.setAttribute("data-action", "qr");
            qrBtn.setAttribute("data-id", item.shortId || "");
            qrBtn.setAttribute("data-url", item.shortUrl || "");
            qrBtn.className = "px-2 py-1 rounded text-xs border border-light-outline-variant dark:border-[#2E2E38] hover:bg-light-surface-container-low dark:hover:bg-[#27272F]";
            qrBtn.textContent = "QR";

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
            tdActions.appendChild(qrBtn);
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

    async function loadLinks() {
        const requestId = ++state.latestRequestId;
        els.linksTbody.textContent = "";
        els.linksEmpty.classList.add("hidden");
        els.linksError.classList.add("hidden");
        els.linksLoading.classList.remove("hidden");

        try {
            const data = await fetchLinks({
                limit: state.limit + 1,
                offset: state.offset,
                q: state.searchQuery,
            });
            if (requestId !== state.latestRequestId) return;

            const rawLinks = data.urls || [];
            state.hasMore = rawLinks.length > state.limit;
            state.links = rawLinks.slice(0, state.limit);
            renderLinks();
        } catch (err) {
            if (requestId !== state.latestRequestId) return;
            els.linksLoading.classList.add("hidden");
            els.linksErrorMsg.textContent = err.message || "Couldn't load links.";
            els.linksError.classList.remove("hidden");
        }
    }

    els.shortenForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        els.formError.classList.add("hidden");
        els.submitBtn.disabled = true;

        const payload = { url: normalizeInputUrl(els.inputUrl.value) };
        const customId = els.inputCustomId.value.trim();
        const expiresIn = els.inputExpires.value;
        if (customId) payload.customId = customId;
        if (expiresIn) payload.expiresIn = Number(expiresIn);

        try {
            const data = await createShortUrl(payload);
            els.createdCard.classList.remove("hidden");
            els.createdShortUrl.textContent = data.shortUrl;
            els.createdShortUrl.href = data.shortUrl;
            els.createdOpenBtn.href = data.shortUrl;
            els.createdTargetUrl.textContent = `Redirects to: ${data.redirectURL}`;
            els.createdCopyBtn.onclick = () => copyText(data.shortUrl);
            els.createdQrBtn.onclick = () =>
                onOpenQr({
                    shortId: data.id,
                    shortUrl: data.shortUrl,
                    triggerEl: els.createdQrBtn,
                });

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
        } else if (action === "qr") {
            onOpenQr({
                shortId: btn.dataset.id,
                shortUrl: btn.dataset.url,
                triggerEl: btn,
            });
        } else if (action === "analytics") {
            await onOpenAnalytics(btn.dataset.id);
        } else if (action === "delete") {
            const id = btn.dataset.id;
            if (!confirm(`Delete short link /${id}?`)) return;
            try {
                await deleteShortUrl(id);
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

    return { loadLinks };
}
