const db = require("../connector");

async function createContactMessage({ name, email, subject, message }) {
    const result = await db.query(
        `INSERT INTO contact_messages (name, email, subject, message)
         VALUES ($1, $2, $3, $4)
         RETURNING id, created_at`,
        [name, email, subject, message]
    );
    return result.rows[0];
}

module.exports = {
    createContactMessage,
};
