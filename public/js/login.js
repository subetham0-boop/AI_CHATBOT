
const loginForm = document.getElementById("loginForm");

loginForm.addEventListener("submit", async function (event) {

    event.preventDefault();

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const message = document.getElementById("message");

    try {

        const response = await fetch("/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                email,
                password
            })
        });

        const result = await response.json();

        message.textContent = result.message;

        if (response.ok) {

            message.style.color = "green";
            loginForm.reset();

            window.location.href = "/chatbot";

        } else {

            message.style.color = "red";

        }

    } catch (error) {

        message.textContent = "Unable to connect to the server!";
        message.style.color = "red";

        console.error(error);
    }
});
