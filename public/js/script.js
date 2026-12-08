
const API_URL = "https://ai-chatbot-qd2i.onrender.com";

let currentChatId = null;

const chatForm = document.getElementById("chatForm");
const userInput = document.getElementById("userInput");
const chatMessages = document.getElementById("chatMessages");
const chatList = document.getElementById("chatList");
const newChatBtn = document.getElementById("newChatBtn");
const logoutBtn = document.getElementById("logoutBtn");
const currentChatTitle = document.getElementById("currentChatTitle");

// Common fetch settings
async function apiFetch(endpoint, options = {}) {
    return fetch(`${API_URL}${endpoint}`, {
        ...options,
        credentials: "include",
        headers: {
            ...(options.headers || {})
        }
    });
}

// Display a message
function displayMessage(message, type) {
    const messageDiv = document.createElement("div");
    messageDiv.classList.add(type);
    messageDiv.textContent = message;
    chatMessages.appendChild(messageDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Load previous chats
async function loadChatList() {
    try {
        const response = await apiFetch("/api/chats");

        if (response.status === 401) {
            window.location.href = "/login.html";
            return [];
        }

        const data = await response.json();

        chatList.innerHTML = "";

        data.chats.forEach(chat => {
            const chatItem = document.createElement("button");

            chatItem.type = "button";
            chatItem.textContent = chat.title;
            chatItem.classList.add("chat-history-item");

            chatItem.addEventListener("click", () => {
                openChat(chat.id);
            });

            chatList.appendChild(chatItem);
        });

        return data.chats;

    } catch (error) {
        console.error("Chat List Error:", error);
        return [];
    }
}

// Create a new chat
async function createNewChat() {
    try {
        const response = await apiFetch("/api/chats", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            }
        });

        if (response.status === 401) {
            window.location.href = "/login.html";
            return;
        }

        const data = await response.json();

        if (!response.ok) {
            alert(data.message || "Unable to create chat");
            return;
        }

        currentChatId = data.chat.id;

        chatMessages.innerHTML = "";
        currentChatTitle.textContent = "New Chat";

        displayMessage(
            "Hello! 👋 I'm your AI assistant. How can I help you today?",
            "bot-message"
        );

        await loadChatList();

    } catch (error) {
        console.error("New Chat Error:", error);
    }
}

// Open an existing chat
async function openChat(chatId) {
    try {
        const response = await apiFetch(
            `/api/chats/${chatId}/messages`
        );

        if (response.status === 401) {
            window.location.href = "/login.html";
            return;
        }

        if (!response.ok) {
            alert("Unable to open this chat");
            return;
        }

        const data = await response.json();

        currentChatId = chatId;
        currentChatTitle.textContent = data.chat.title;
        chatMessages.innerHTML = "";

        if (data.messages.length === 0) {
            displayMessage(
                "Hello! 👋 I'm your AI assistant. How can I help you today?",
                "bot-message"
            );
        }

        data.messages.forEach(item => {
            displayMessage(item.user_message, "user-message");
            displayMessage(item.ai_response, "bot-message");
        });

        chatMessages.scrollTop = chatMessages.scrollHeight;

    } catch (error) {
        console.error("Open Chat Error:", error);
    }
}

// Send a message
chatForm.addEventListener("submit", async function(event) {
    event.preventDefault();

    const message = userInput.value.trim();

    if (!message) return;

    if (!currentChatId) {
        alert("Please create a new chat first.");
        return;
    }

    displayMessage(message, "user-message");
    userInput.value = "";

    const loadingMessage = document.createElement("div");
    loadingMessage.classList.add("bot-message");
    loadingMessage.textContent = "AI is thinking...";
    chatMessages.appendChild(loadingMessage);

    try {
        const response = await apiFetch("/api/chat", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                message: message,
                chatId: currentChatId
            })
        });

        const data = await response.json();

        if (response.ok) {
            loadingMessage.textContent = data.reply;

            await loadChatList();

            const chatsResponse = await apiFetch("/api/chats");
            const chatData = await chatsResponse.json();

            const currentChat = chatData.chats.find(
                chat => String(chat.id) === String(currentChatId)
            );

            if (currentChat) {
                currentChatTitle.textContent = currentChat.title;
            }

        } else {
            loadingMessage.textContent =
                data.message || "Something went wrong.";
        }

    } catch (error) {
        loadingMessage.textContent =
            "Unable to connect to the server.";

        console.error("Chat Error:", error);
    }

    chatMessages.scrollTop = chatMessages.scrollHeight;
});

// New Chat button
newChatBtn.addEventListener("click", createNewChat);

// Logout button
logoutBtn.addEventListener("click", async function() {
    try {
        const response = await apiFetch("/api/logout", {
            method: "POST"
        });

        const data = await response.json();

        if (response.ok) {
            window.location.href = "/login.html";
        } else {
            alert(data.message || "Logout failed");
        }

    } catch (error) {
        console.error("Logout Error:", error);
        alert("Unable to logout");
    }
});

// Load previous chats when page opens
async function initializeChatbot() {
    const chats = await loadChatList();

    if (chats.length > 0) {
        await openChat(chats[0].id);
    } else {
        await createNewChat();
    }
}

initializeChatbot();
