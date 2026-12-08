
const express = require("express");
const ollama = require("ollama").default;
const path = require("path");
require("dotenv").config();

const {
    pool,
    createUsersTable,
    createChatsTable,
    createChatHistoryTable,
    migrateChatHistory
} = require("./database");

const bcrypt = require("bcrypt");
const session = require("express-session");
const cors = require("cors");
const app = express();
const PORT = process.env.PORT || 3000;

// REQUEST MONITOR
app.use((req, res, next) => {
    console.log("REQUEST:", req.method, req.url);
    next();
});

// MIDDLEWARE
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// SESSION

// MIDDLEWARE
app.set("trust proxy", 1);

app.use(cors({
    origin: "https://subetha-ai-chatbot.netlify.app",
    credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// SESSION
const isProduction = process.env.NODE_ENV === "production";

app.use(session({
    secret: process.env.SESSION_SECRET || "change-this-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? "none" : "lax",
        maxAge: 60 * 60 * 1000
    }
}));

// HOME PAGE
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "login.html"));
});

// REGISTER PAGE
app.get("/register", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "register.html"));
});

// PROTECT CHATBOT PAGE
app.use(["/chatbot", "/chatbot.html"], (req, res, next) => {
    if (!req.session.userId) {
        return res.redirect("/");
    }
    next();
});

// CHATBOT PAGE
app.get("/chatbot", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "chatbot.html"));
});

// SERVE FRONTEND FILES
app.use(express.static(path.join(__dirname, "public")));

// BACKEND TEST
app.get("/api/test", (req, res) => {
    res.json({
        message: "AI Chatbot Backend is Working!"
    });
});

// ========================================
// USER REGISTRATION API
// ========================================

app.post("/api/register", async (req, res) => {
    try {
        const { name, email, password } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({
                message: "All fields are required"
            });
        }

        if (password.length < 6) {
            return res.status(400).json({
                message: "Password must contain at least 6 characters"
            });
        }

        const normalizedEmail = email.toLowerCase().trim();

        const existingUser = await pool.query(
            "SELECT id FROM users WHERE email = $1",
            [normalizedEmail]
        );

        if (existingUser.rows.length > 0) {
            return res.status(409).json({
                message: "Email already registered"
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        await pool.query(
            `INSERT INTO users (name, email, password_hash)
             VALUES ($1, $2, $3)`,
            [name.trim(), normalizedEmail, hashedPassword]
        );

        res.status(201).json({
            message: "Registration successful!",
            redirect: "/"
        });

    } catch (error) {
        console.error("Registration Error:", error);

        res.status(500).json({
            message: "Registration failed"
        });
    }
});

// ========================================
// USER LOGIN API
// ========================================

app.post("/api/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                message: "Email and password are required"
            });
        }

        const result = await pool.query(
            "SELECT * FROM users WHERE email = $1",
            [email.toLowerCase().trim()]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const user = result.rows[0];

        const passwordMatch = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!passwordMatch) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        req.session.userId = user.id;

        req.session.save((error) => {
            if (error) {
                console.error("Session Save Error:", error);

                return res.status(500).json({
                    message: "Unable to create login session"
                });
            }

            res.json({
                message: "Login successful!",
                redirect: "/chatbot.html"
            });
        });

    } catch (error) {
        console.error("Login Error:", error);

        res.status(500).json({
            message: "Server error"
        });
    }
});

// ========================================
// CREATE NEW CHAT
// ========================================

app.post("/api/chats", async (req, res) => {
    try {
        const userId = req.session.userId;

        if (!userId) {
            return res.status(401).json({
                message: "Please login first"
            });
        }

        const result = await pool.query(
            `INSERT INTO chats (user_id, title)
             VALUES ($1, $2)
             RETURNING id, title, created_at`,
            [userId, "New Chat"]
        );

        res.status(201).json({
            message: "New chat created successfully!",
            chat: result.rows[0]
        });

    } catch (error) {
        console.error("Create Chat Error:", error);

        res.status(500).json({
            message: "Unable to create new chat"
        });
    }
});

// ========================================
// GET ALL CHATS FOR LOGGED-IN USER
// ========================================

app.get("/api/chats", async (req, res) => {
    try {
        const userId = req.session.userId;

        if (!userId) {
            return res.status(401).json({
                message: "Please login first"
            });
        }

        const result = await pool.query(
            `SELECT id, title, created_at
             FROM chats
             WHERE user_id = $1
             ORDER BY created_at DESC`,
            [userId]
        );

        res.json({
            chats: result.rows
        });

    } catch (error) {
        console.error("Get Chats Error:", error);

        res.status(500).json({
            message: "Unable to load chats"
        });
    }
});

// ========================================
// GET MESSAGES FROM A PARTICULAR CHAT
// ========================================

app.get("/api/chats/:chatId/messages", async (req, res) => {
    try {
        const userId = req.session.userId;
        const chatId = req.params.chatId;

        if (!userId) {
            return res.status(401).json({
                message: "Please login first"
            });
        }

        // Verify chat ownership
        const chat = await pool.query(
            `SELECT id, title
             FROM chats
             WHERE id = $1 AND user_id = $2`,
            [chatId, userId]
        );

        if (chat.rows.length === 0) {
            return res.status(404).json({
                message: "Chat not found"
            });
        }

        // Get messages from this conversation
        const result = await pool.query(
            `SELECT id, user_message, ai_response, created_at
             FROM chat_history
             WHERE chat_id = $1 AND user_id = $2
             ORDER BY created_at ASC`,
            [chatId, userId]
        );

        res.json({
            chat: chat.rows[0],
            messages: result.rows
        });

    } catch (error) {
        console.error("Open Chat Error:", error);

        res.status(500).json({
            message: "Unable to open chat"
        });
    }
});

// ========================================
// AI CHAT API - ONLY ONE CHAT ROUTE
// ========================================

app.post("/api/chat", async (req, res) => {
    console.log("CHAT API REQUEST RECEIVED!");

    try {
        const { message, chatId } = req.body;
        const userId = req.session.userId;

        if (!userId) {
            return res.status(401).json({
                message: "Please login first"
            });
        }

        if (
            typeof message !== "string" ||
            !message.trim() ||
            !chatId
        ) {
            return res.status(400).json({
                message: "Message and chat ID are required"
            });
        }

        // Check whether this chat belongs to the user
        const chat = await pool.query(
            `SELECT id, title
             FROM chats
             WHERE id = $1 AND user_id = $2`,
            [chatId, userId]
        );

        if (chat.rows.length === 0) {
            return res.status(404).json({
                message: "Chat not found"
            });
        }

        // Get AI response from Ollama
        const response = await ollama.chat({
            model: "llama3.2:1b",
            messages: [
                {
                    role: "user",
                    content: message.trim()
                }
            ]
        });

        const aiReply = response.message.content;

        // Save both messages under the correct chat ID
        await pool.query(
            `INSERT INTO chat_history
             (chat_id, user_id, user_message, ai_response)
             VALUES ($1, $2, $3, $4)`,
            [chatId, userId, message.trim(), aiReply]
        );

        // Update the chat title using its first message
        if (chat.rows[0].title === "New Chat") {
            await pool.query(
                `UPDATE chats
                 SET title = LEFT($1, 50)
                 WHERE id = $2 AND user_id = $3`,
                [message.trim(), chatId, userId]
            );
        }

        res.json({
            reply: aiReply
        });

    } catch (error) {
        console.error("Chat Error:", error);

        res.status(500).json({
            message: "Unable to get AI response"
        });
    }
});

// ========================================
// LOGOUT API
// ========================================

app.post("/api/logout", (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            console.error("Logout Error:", error);

            return res.status(500).json({
                message: "Unable to logout"
            });
        }

        res.clearCookie("connect.sid");

        res.json({
            message: "Logout successful!",
            redirect: "/"
        });
    });
});

// ========================================
// START SERVER AFTER DATABASE SETUP
// ========================================

async function startServer() {
    try {
        await createUsersTable();
        await createChatsTable();
        await createChatHistoryTable();
        await migrateChatHistory();

        app.listen(PORT, () => {
            console.log(`Server running at http://localhost:${PORT}`);
        });

    } catch (error) {
        console.error("Server startup failed:", error.message);
        process.exit(1);
    }
}

startServer();
