import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
    getAuth,
    onAuthStateChanged,
    signOut,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { firebaseConfig } from "/firebase-config.js";

let authInstance = null;
let currentUser = null;

export function hasValidFirebaseConfig() {
    return Boolean(
        firebaseConfig &&
            firebaseConfig.apiKey &&
            !firebaseConfig.apiKey.startsWith("PASTE_")
    );
}

function getAuthInstance() {
    if (!authInstance) {
        const app = initializeApp(firebaseConfig);
        authInstance = getAuth(app);
    }
    return authInstance;
}

export function watchAuthState(onSignedIn, onSignedOut) {
    const auth = getAuthInstance();
    return onAuthStateChanged(auth, (user) => {
        currentUser = user || null;
        if (user) {
            onSignedIn(user);
        } else {
            onSignedOut();
        }
    });
}

export async function getIdToken(forceRefresh = false) {
    if (!currentUser) {
        window.location.replace("/login");
        throw new Error("Not authenticated");
    }
    return currentUser.getIdToken(forceRefresh);
}

export async function signOutUser() {
    if (!authInstance) return;
    await signOut(authInstance);
    window.location.replace("/login");
}
