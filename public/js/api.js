import { getIdToken } from "/js/auth.js";

export async function parseJsonResponse(res, fallbackMessage) {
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
    let token = await getIdToken(false);
    let res = await fetch(url, {
        ...options,
        headers: {
            ...(options.headers || {}),
            Authorization: `Bearer ${token}`,
        },
    });

    if (res.status === 401) {
        // Retry once with a fresh token; do not redirect to /login here to avoid looping while signed into Firebase.
        token = await getIdToken(true);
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

export async function fetchHealth() {
    const res = await fetch("/health");
    const data = await res.json();
    return res.ok && data.db === "connected";
}

export async function fetchLinks({ limit, offset, q }) {
    const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
    });
    if (q) {
        params.set("q", q);
    }
    const res = await authFetch(`/url?${params.toString()}`);
    return parseJsonResponse(res, "Couldn't load links");
}

export async function createShortUrl(payload) {
    const res = await authFetch("/url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    return parseJsonResponse(res, "Failed to shorten URL");
}

export async function deleteShortUrl(shortId) {
    const res = await authFetch(`/url/${encodeURIComponent(shortId)}`, {
        method: "DELETE",
    });
    return parseJsonResponse(res, "Failed to delete link");
}

export async function fetchAnalytics(shortId) {
    const res = await authFetch(`/url/analytics/${encodeURIComponent(shortId)}`);
    return parseJsonResponse(res, "Failed to fetch analytics");
}
