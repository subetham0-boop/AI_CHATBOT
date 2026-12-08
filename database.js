
const { Pool } = require("pg");
require("dotenv").config();

// PostgreSQL connection
const pool = new Pool(
    process.env.DATABASE_URL
        ? {
            connectionString: process.env.DATABASE_URL,
            ssl: {
                rejectUnauthorized: false
            }
        }
        : {
            host: process.env.DB_HOST,
            port: process.env.DB_PORT,
            database: process.env.DB_NAME,
            user: process.env.DB_USER,
            password: process.env.DB_PASSWORD
        }
);

// Test database connection
pool.connect()
    .then(client => {
        console.log("PostgreSQL Connected Successfully!");
        client.release();
    })
    .catch(error => {
        console.error("Database Connection Failed:", error.message);
    });

// Create users table
async function createUsersTable() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
            id SERIAL PRIMARY KEY,
            name VARCHAR(100) NOT NULL,
            email VARCHAR(150) UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);

    console.log("Users table created successfully!");
}

// Create separate chats table
async function createChatsTable() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS chats (
            id SERIAL PRIMARY KEY,
            user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
            title VARCHAR(200) NOT NULL DEFAULT 'New Chat',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);

    console.log("Chats table created successfully!");
}

// Create chat messages table
async function createChatHistoryTable() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS chat_history (
            id SERIAL PRIMARY KEY,
            chat_id INTEGER REFERENCES chats(id) ON DELETE CASCADE,
            user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
            user_message TEXT NOT NULL,
            ai_response TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);

    console.log("Chat History table created successfully!");
}

async function migrateChatHistory() {
    try {
        // Add chat_id column to the existing table
        await pool.query(`
            ALTER TABLE chat_history
            ADD COLUMN IF NOT EXISTS chat_id INTEGER
            REFERENCES chats(id) ON DELETE CASCADE
        `);

        // Create one previous-history conversation per user
        const result = await pool.query(`
            INSERT INTO chats (user_id, title)
            SELECT DISTINCT h.user_id, 'Previous Chat History'
            FROM chat_history h
            WHERE h.chat_id IS NULL
              AND h.user_id IS NOT NULL
            RETURNING id, user_id
        `);

        // Connect old messages to their new conversation
        for (const chat of result.rows) {
            await pool.query(
                `UPDATE chat_history
                 SET chat_id = $1
                 WHERE user_id = $2 AND chat_id IS NULL`,
                [chat.id, chat.user_id]
            );
        }

        console.log("Chat History Migration Completed!");

    } catch (error) {
        console.error("Migration Error:", error.message);
        throw error;
    }
}

module.exports = {
    pool,
    createUsersTable,
    createChatsTable,
    createChatHistoryTable,
    migrateChatHistory
};

