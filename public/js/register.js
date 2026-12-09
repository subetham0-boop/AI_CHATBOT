
const registerForm = document.getElementById("registerForm");

registerForm.addEventListener("submit", async function (event) {

    event.preventDefault();

    const username = document.getElementById("username").value.trim();
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const message = document.getElementById("message");

    try {

        const response = await fetch("/register", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                username,
                email,
                password
            })
        });

        const result = await response.json();

        message.textContent = result.message;

        if (response.ok) {

            message.style.color = "green";
            registerForm.reset();

            setTimeout(function () {
                window.location.href = "/login";
            }, 1500);

        } else {

            message.style.color = "red";

        }

    } catch (error) {

        message.textContent = "Unable to connect to the server!";
        message.style.color = "red";

        console.error(error);
    }
});
