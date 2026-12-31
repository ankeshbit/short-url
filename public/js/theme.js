const THEME_STORAGE_KEY = "linkly-theme";

function safeGet(key) {
    try {
        return window.localStorage.getItem(key);
    } catch {
        return null;
    }
}

function safeSet(key, value) {
    try {
        window.localStorage.setItem(key, value);
    } catch {
        // Ignore blocked storage in private browsing.
    }
}

export function initTheme() {
    const saved = safeGet(THEME_STORAGE_KEY);
    const prefersDark =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches;
    const useDark = saved ? saved === "dark" : prefersDark;
    document.documentElement.classList.toggle("dark", useDark);
}

export function toggleTheme() {
    const isDark = document.documentElement.classList.toggle("dark");
    safeSet(THEME_STORAGE_KEY, isDark ? "dark" : "light");
    return isDark;
}

export function bindThemeToggle(button) {
    initTheme();
    if (button) {
        button.addEventListener("click", toggleTheme);
    }
}
