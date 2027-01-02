import { fetchHealth } from "/js/api.js";
import { hasValidFirebaseConfig, signOutUser, watchAuthState } from "/js/auth.js";
import { initAnalytics } from "/js/analytics.js";
import { initLinks } from "/js/links.js";
import { initQrModal } from "/js/qr.js";
import { bindThemeToggle } from "/js/theme.js";

let isSignedIn = false;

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

function switchView(view) {
    if (!isSignedIn) return;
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
        const ok = await fetchHealth();
        els.healthStatus.textContent = ok ? "Connected" : "Degraded";
        els.healthStatus.className = ok
            ? "font-medium text-success dark:text-[#86EFAC]"
            : "font-medium text-light-error";
    } catch {
        els.healthStatus.textContent = "Offline";
        els.healthStatus.className = "font-medium text-light-error";
    }
}

function renderProfile(user) {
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
}

bindThemeToggle(els.themeToggle);

const analytics = initAnalytics();
const qrModal = initQrModal();
const links = initLinks({
    showToast,
    copyText,
    onOpenAnalytics: async (shortId) => {
        switchView("analytics");
        await analytics.loadAnalytics(shortId);
    },
    onOpenQr: (opts) => qrModal.openQrModal(opts),
});

els.navDashboard.addEventListener("click", () => switchView("dashboard"));
els.navAnalytics.addEventListener("click", () => switchView("analytics"));
els.navProfile.addEventListener("click", () => switchView("profile"));
els.signOutBtn.addEventListener("click", signOutUser);
els.profileSignOutBtn.addEventListener("click", signOutUser);

if (!hasValidFirebaseConfig()) {
    els.authLoading.textContent =
        "Firebase config is not set yet. Paste your firebaseConfig in public/firebase-config.js.";
} else {
    watchAuthState(
        (user) => {
            isSignedIn = true;
            renderProfile(user);
            els.userPanel.classList.remove("hidden");
            els.authLoading.classList.add("hidden");
            els.viewDashboard.classList.remove("hidden");

            checkHealth();
            links.loadLinks();
        },
        () => {
            window.location.replace("/login");
        }
    );
}
