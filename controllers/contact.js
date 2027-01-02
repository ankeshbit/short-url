const Contact = require("../models/contact");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LIMITS = {
    name: 100,
    email: 254,
    subject: 150,
    message: 2000,
};

function validateField(value, fieldName, maxLength) {
    if (typeof value !== "string") {
        return { valid: false, error: `${fieldName} is required` };
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return { valid: false, error: `${fieldName} is required` };
    }
    if (trimmed.length > maxLength) {
        return {
            valid: false,
            error: `${fieldName} must be at most ${maxLength} characters`,
        };
    }
    return { valid: true, value: trimmed };
}

async function handleCreateContactMessage(req, res) {
    const body = req.body || {};

    // Silently accept honeypot hits without storing them so bots don't retry.
    if (typeof body.website === "string" && body.website.trim().length > 0) {
        return res.status(201).json({
            ok: true,
            message: "Thanks! Your message has been sent.",
        });
    }

    const nameCheck = validateField(body.name, "Name", LIMITS.name);
    if (!nameCheck.valid) {
        return res.status(400).json({ error: nameCheck.error });
    }

    const emailCheck = validateField(body.email, "Email", LIMITS.email);
    if (!emailCheck.valid) {
        return res.status(400).json({ error: emailCheck.error });
    }
    if (!EMAIL_REGEX.test(emailCheck.value)) {
        return res.status(400).json({ error: "Please enter a valid email address" });
    }

    const subjectCheck = validateField(body.subject, "Subject", LIMITS.subject);
    if (!subjectCheck.valid) {
        return res.status(400).json({ error: subjectCheck.error });
    }

    const messageCheck = validateField(body.message, "Message", LIMITS.message);
    if (!messageCheck.valid) {
        return res.status(400).json({ error: messageCheck.error });
    }

    const saved = await Contact.createContactMessage({
        name: nameCheck.value,
        email: emailCheck.value,
        subject: subjectCheck.value,
        message: messageCheck.value,
    });

    return res.status(201).json({
        ok: true,
        id: saved.id,
        message: "Thanks! Your message has been sent.",
    });
}

module.exports = {
    handleCreateContactMessage,
};
