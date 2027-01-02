const crypto = require("node:crypto");

const BASE62_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const RESERVED_IDS = new Set([
    "url",
    "api",
    "dashboard",
    "dashboard.html",
    "login",
    "login.html",
    "contact",
    "contact.html",
    "health",
    "favicon.ico",
    "robots.txt",
    "index.html",
    "app.js",
    "firebase-config.js",
    "logo.png",
]);
const CUSTOM_ID_REGEX = /^[a-zA-Z0-9_-]{3,32}$/;
const MAX_URL_LENGTH = 2048;

/**
 * Generates a URL-safe base62 short ID using cryptographic randomness.
 */
function generateShortId(length = 8) {
    const bytes = crypto.randomBytes(length);
    let id = "";
    for (let i = 0; i < length; i++) {
        id += BASE62_ALPHABET[bytes[i] % BASE62_ALPHABET.length];
    }
    return id;
}

/**
 * Validates and normalizes an incoming URL.
 * Only http: and https: protocols are allowed.
 */
function validateAndNormalizeUrl(rawUrl) {
    if (typeof rawUrl !== "string") {
        return { valid: false, error: "url must be a string" };
    }

    const trimmed = rawUrl.trim();
    if (!trimmed) {
        return { valid: false, error: "url is required" };
    }

    if (trimmed.length > MAX_URL_LENGTH) {
        return { valid: false, error: `url exceeds maximum length of ${MAX_URL_LENGTH} characters` };
    }

    let parsed;
    try {
        parsed = new globalThis.URL(trimmed);
    } catch {
        return { valid: false, error: "Invalid URL format. Include http:// or https://" };
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return { valid: false, error: "Only http:// and https:// URLs are supported" };
    }

    if (!parsed.hostname) {
        return { valid: false, error: "URL must include a valid hostname" };
    }

    if (!isValidHostname(parsed.hostname)) {
        return { valid: false, error: "URL hostname contains invalid characters" };
    }

    return { valid: true, url: parsed.toString() };
}

/**
 * Validates a parsed URL hostname (allows IPv6 literals, IPv4, localhost, and punycode/ASCII domains).
 */
function isValidHostname(hostname) {
    if (hostname.startsWith("[") && hostname.endsWith("]")) {
        const inner = hostname.slice(1, -1);
        return /^[0-9a-fA-F:.]+$/.test(inner);
    }

    const normalized = hostname.endsWith(".") ? hostname.slice(0, -1) : hostname;
    if (!normalized || normalized.length > 253) {
        return false;
    }

    const labels = normalized.split(".");
    return labels.every(
        (label) =>
            label.length >= 1 &&
            label.length <= 63 &&
            /^[a-zA-Z0-9_-]+$/.test(label) &&
            !label.startsWith("-") &&
            !label.endsWith("-")
    );
}

/**
 * Validates an optional custom shortId alias.
 */
function validateCustomShortId(alias) {
    if (typeof alias !== "string") {
        return { valid: false, error: "customId must be a string" };
    }

    const trimmed = alias.trim();
    if (RESERVED_IDS.has(trimmed.toLowerCase())) {
        return { valid: false, error: "This customId is reserved" };
    }

    if (!CUSTOM_ID_REGEX.test(trimmed)) {
        return {
            valid: false,
            error: "customId must be 3-32 characters using only letters, numbers, '-' or '_'",
        };
    }

    return { valid: true, shortId: trimmed };
}

module.exports = {
    generateShortId,
    validateAndNormalizeUrl,
    validateCustomShortId,
    RESERVED_IDS,
};
