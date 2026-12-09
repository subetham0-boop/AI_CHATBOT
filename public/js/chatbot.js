
const chatHistory = document.getElementById("chatHistory");
const chatMessages = document.getElementById("chatMessages");
const chatForm = document.getElementById("chatForm");
const userInput = document.getElementById("userInput");

const newChatBtn = document.getElementById("newChatBtn");
const sendBtn = document.getElementById("sendBtn");
const chatTitle = document.getElementById("chatTitle");

const logoutBtn = document.getElementById("logoutBtn");
const menuBtn = document.getElementById("menuBtn");
const sidebar = document.getElementById("sidebar");

let currentChatId = null;


// ---------------------------------
// DISPLAY WELCOME MESSAGE
// ---------------------------------

function showWelcomeMessage() {

    chatMessages.innerHTML = `
        <div class="welcome-message">
            <h1>How can I help you today?</h1>
            <p>Ask me anything!</p>
        </div>
    `;
}


// ---------------------------------
// DISPLAY CHAT MESSAGE
// ---------------------------------

function displayMessage(role, content) {

    const message = document.createElement("div");

    message.classList.add("message");

    if (role === "user") {
        message.classList.add("user-message");
    } else {
        message.classList.add("ai-message");
    }

    const heading = document.createElement("strong");

    heading.textContent = role === "user" ? "You" : "AI";

    const paragraph = document.createElement("p");

    paragraph.textContent = content;

    message.appendChild(heading);
    message.appendChild(paragraph);

    chatMessages.appendChild(message);

    chatMessages.scrollTop = chatMessages.scrollHeight;
}


// ---------------------------------
// LOAD CHAT HISTORY
// ---------------------------------

async function loadChatHistory() {

    try {

        const response = await fetch("/api/chats");

        const result = await response.json();

        if (!response.ok) {

            window.location.href = "/login";
            return;
        }

        chatHistory.innerHTML = "";

        result.chats.forEach(chat => {

            const item = document.createElement("div");

            item.className = "history-item";

            if (chat.id === currentChatId) {
                item.classList.add("active");
            }

            // Chat title button
            const titleButton = document.createElement("button");

            titleButton.className = "history-title";
            titleButton.textContent = chat.title;

            titleButton.addEventListener("click", function () {
                openChat(chat.id);
            });

            // Rename button
            const renameButton = document.createElement("button");

            renameButton.className = "history-action";
            renameButton.textContent = "✎";
            renameButton.title = "Rename chat";

            renameButton.addEventListener("click", function () {

                renameChat(chat.id, chat.title);

            });

            // Delete button
            const deleteButton = document.createElement("button");

            deleteButton.className = "history-action";
            deleteButton.textContent = "×";
            deleteButton.title = "Delete chat";

            deleteButton.addEventListener("click", function () {

                removeChat(chat.id);

            });

            item.appendChild(titleButton);
            item.appendChild(renameButton);
            item.appendChild(deleteButton);

            chatHistory.appendChild(item);

        });

    } catch (error) {

        console.error("Unable to load chat history:", error);

    }
}


// ---------------------------------
// CREATE NEW CHAT
// ---------------------------------

async function createNewChat() {

    try {

        const response = await fetch("/api/chats", {
            method: "POST"
        });

        const result = await response.json();

        if (!response.ok) {

            alert(result.message);
            return false;
        }

        currentChatId = result.chat_id;

        showWelcomeMessage();

        chatTitle.textContent = "New Chat";

        await loadChatHistory();

        userInput.focus();

        return true;

    } catch (error) {

        console.error("Create chat error:", error);

        alert("Unable to create a new chat.");

        return false;
    }
}


// ---------------------------------
// OPEN PREVIOUS CHAT
// ---------------------------------

async function openChat(chatId) {

    try {

        const response = await fetch(`/api/chats/${chatId}`);

        const result = await response.json();

        if (!response.ok) {

            alert(result.message);
            return;
        }

        currentChatId = chatId;

        chatTitle.textContent = result.title;

        chatMessages.innerHTML = "";

        if (result.messages.length === 0) {

            showWelcomeMessage();

        } else {

            result.messages.forEach(message => {

                displayMessage(
                    message.role,
                    message.content
                );

            });

        }

        await loadChatHistory();

    } catch (error) {

        console.error("Open chat error:", error);

        alert("Unable to open this conversation.");

    }
}


// ---------------------------------
// SEND MESSAGE TO AI
// ---------------------------------

chatForm.addEventListener("submit", async function (event) {

    event.preventDefault();

    const message = userInput.value.trim();

    if (!message) {
        return;
    }

    // Create a chat if none is selected
    if (currentChatId === null) {

        const created = await createNewChat();

        if (!created) {
            return;
        }
    }

    const chatId = currentChatId;

    // Remove welcome message
    const welcome = chatMessages.querySelector(".welcome-message");

    if (welcome) {
        welcome.remove();
    }

    // Display user message
    displayMessage("user", message);

    userInput.value = "";

    sendBtn.disabled = true;
    sendBtn.textContent = "Thinking...";

    // Temporary loading message
    const loadingMessage = document.createElement("div");

    loadingMessage.className = "message ai-message";
    loadingMessage.textContent = "AI is thinking...";

    chatMessages.appendChild(loadingMessage);

    try {

        const response = await fetch(
            `/api/chats/${chatId}/messages`,
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    message: message
                })
            }
        );

        const result = await response.json();

        loadingMessage.remove();

        if (!response.ok) {

            displayMessage(
                "assistant",
                result.message || "Unable to get AI response."
            );

            return;
        }

        // Display AI response
        displayMessage(
            "assistant",
            result.ai_response
        );

        // Refresh chat history
        await loadChatHistory();

        // Refresh title from saved chat
        const selectedChat = await fetch(`/api/chats/${chatId}`);
        const selectedResult = await selectedChat.json();

        if (selectedChat.ok) {
            chatTitle.textContent = selectedResult.title;
        }

    } catch (error) {

        loadingMessage.remove();

        console.error("Message error:", error);

        displayMessage(
            "assistant",
            "Unable to connect to the AI server. Please try again."
        );

    } finally {

        sendBtn.disabled = false;
        sendBtn.textContent = "Send";

        userInput.focus();

    }

});


// ---------------------------------
// RENAME CHAT
// ---------------------------------

async function renameChat(chatId, oldTitle) {

    const newTitle = prompt(
        "Enter the new chat name:",
        oldTitle
    );

    if (newTitle === null || !newTitle.trim()) {
        return;
    }

    try {

        const response = await fetch(`/api/chats/${chatId}`, {

            method: "PATCH",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                title: newTitle.trim()
            })

        });

        const result = await response.json();

        if (response.ok) {

            if (currentChatId === chatId) {
                chatTitle.textContent = newTitle.trim();
            }

            await loadChatHistory();

        } else {

            alert(result.message);

        }

    } catch (error) {

        console.error("Rename error:", error);

    }

}


// ---------------------------------
// DELETE CHAT
// ---------------------------------

async function removeChat(chatId) {

    const confirmDelete = confirm(
        "Are you sure you want to delete this chat?"
    );

    if (!confirmDelete) {
        return;
    }

    try {

        const response = await fetch(`/api/chats/${chatId}`, {
            method: "DELETE"
        });

        const result = await response.json();

        if (response.ok) {

            if (currentChatId === chatId) {

                currentChatId = null;

                chatTitle.textContent = "New Chat";

                showWelcomeMessage();

            }

            await loadChatHistory();

        } else {

            alert(result.message);

        }

    } catch (error) {

        console.error("Delete error:", error);

    }

}


// ---------------------------------
// NEW CHAT BUTTON
// ---------------------------------

newChatBtn.addEventListener("click", createNewChat);


// ---------------------------------
// LOGOUT BUTTON
// ---------------------------------

logoutBtn.addEventListener("click", async function () {

    try {

        await fetch("/logout", {
            method: "POST"
        });

        window.location.href = "/login";

    } catch (error) {

        console.error("Logout error:", error);

    }

});


// ---------------------------------
// SIDEBAR MENU BUTTON
// ---------------------------------

menuBtn.addEventListener("click", function () {

    sidebar.classList.toggle("hidden");

});


// ---------------------------------
// LOAD HISTORY WHEN PAGE OPENS
// ---------------------------------

loadChatHistory();
