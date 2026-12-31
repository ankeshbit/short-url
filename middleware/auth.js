const { initializeApp, getApps } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

function getFirebaseAuth() {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    if (!projectId) {
        const err = new Error("FIREBASE_PROJECT_ID is not configured");
        err.code = "AUTH_NOT_CONFIGURED";
        throw err;
    }

    const app =
        getApps().length > 0 ? getApps()[0] : initializeApp({ projectId });

    return getAuth(app);
}

async function verifyFirebaseToken(idToken) {
    const auth = getFirebaseAuth();
    return auth.verifyIdToken(idToken);
}

const authService = {
    verifyFirebaseToken,
};

async function requireAuth(req, res, next) {
    if (!process.env.FIREBASE_PROJECT_ID) {
        console.error("FIREBASE_PROJECT_ID is not configured; cannot verify tokens.");
        return res.status(503).json({ error: "Authentication service is not configured" });
    }

    const authHeader = req.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    try {
        const decoded = await authService.verifyFirebaseToken(token);
        if (!decoded || typeof decoded.uid !== "string" || !decoded.uid) {
            return res.status(401).json({ error: "Unauthorized" });
        }
        req.user = {
            uid: decoded.uid,
            email: decoded.email || null,
        };
        return next();
    } catch (err) {
        if (err && err.code === "AUTH_NOT_CONFIGURED") {
            console.error(err.message);
            return res.status(503).json({ error: "Authentication service is not configured" });
        }
        console.error("Auth verification failed:", err && err.message ? err.message : err);
        return res.status(401).json({ error: "Unauthorized" });
    }
}

module.exports = {
    requireAuth,
    authService,
    getFirebaseAuth,
};
