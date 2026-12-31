import { fetchAnalytics } from "/js/api.js";

function formatDate(value) {
    if (!value) return "—";
    return new Date(value).toLocaleString();
}

export function initAnalytics() {
    let activeShortId = null;

    const els = {
        lookupForm: document.getElementById("analytics-lookup-form"),
        idInput: document.getElementById("analytics-id-input"),
        errorBox: document.getElementById("analytics-error"),
        loadingBox: document.getElementById("analytics-loading"),
        emptyBox: document.getElementById("analytics-empty"),
        contentBox: document.getElementById("analytics-content"),
        shortId: document.getElementById("an-short-id"),
        targetUrl: document.getElementById("an-target-url"),
        refreshBtn: document.getElementById("an-refresh-btn"),
        totalClicks: document.getElementById("an-total-clicks"),
        status: document.getElementById("an-status"),
        created: document.getElementById("an-created"),
        lastVisit: document.getElementById("an-last-visit"),
        visitsList: document.getElementById("an-visits-list"),
    };

    async function loadAnalytics(shortId) {
        activeShortId = shortId;
        els.idInput.value = shortId;
        els.errorBox.classList.add("hidden");
        els.emptyBox.classList.add("hidden");
        els.contentBox.classList.add("hidden");
        els.loadingBox.classList.remove("hidden");

        try {
            const data = await fetchAnalytics(shortId);
            els.loadingBox.classList.add("hidden");
            els.contentBox.classList.remove("hidden");

            els.shortId.textContent = `/${data.shortId}`;
            els.targetUrl.textContent = data.redirectURL;
            els.targetUrl.href = data.redirectURL;
            els.totalClicks.textContent = String(data.totalClicks);
            els.status.textContent = data.isExpired ? "Expired" : "Active";
            els.status.className = data.isExpired
                ? "text-lg font-semibold mt-1 text-light-error"
                : "text-lg font-semibold mt-1 text-success dark:text-[#86EFAC]";
            els.created.textContent = formatDate(data.createdAt);
            els.lastVisit.textContent = formatDate(data.lastVisitedAt);

            els.visitsList.textContent = "";
            if (!data.analytics || data.analytics.length === 0) {
                const emptyLi = document.createElement("li");
                emptyLi.className = "py-3 text-light-on-surface-variant dark:text-[#A1A1AA]";
                emptyLi.textContent = "No visits recorded yet.";
                els.visitsList.appendChild(emptyLi);
            } else {
                for (const visit of data.analytics.slice(0, 50)) {
                    const li = document.createElement("li");
                    li.className = "py-2 flex items-center justify-between";
                    const labelSpan = document.createElement("span");
                    labelSpan.textContent = "Visit";
                    const timeSpan = document.createElement("span");
                    timeSpan.textContent = formatDate(visit.timestamp);
                    li.appendChild(labelSpan);
                    li.appendChild(timeSpan);
                    els.visitsList.appendChild(li);
                }
            }
        } catch (err) {
            els.loadingBox.classList.add("hidden");
            els.contentBox.classList.add("hidden");
            els.errorBox.textContent = err.message || "Failed to fetch analytics.";
            els.errorBox.classList.remove("hidden");
        }
    }

    els.lookupForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const id = els.idInput.value.trim();
        if (id) await loadAnalytics(id);
    });

    els.refreshBtn.addEventListener("click", () => {
        if (activeShortId) loadAnalytics(activeShortId);
    });

    return { loadAnalytics };
}
