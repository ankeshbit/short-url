const express = require("express");
const {
    handleGenerateShortURL,
    handleGetAnalytics,
    handleListUrls,
    handleDeleteShortURL,
} = require("../controllers/url");
const { createRateLimiter } = require("../utils/rateLimiter");

const router = express.Router();
const createLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60 });

router.get("/", handleListUrls);
router.post("/", createLimiter, handleGenerateShortURL);
router.get("/analytics/:shortId", handleGetAnalytics);
router.delete("/:shortId", handleDeleteShortURL);

module.exports = router;
