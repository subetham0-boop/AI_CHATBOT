
import os
import requests

from flask import (
    Flask,
    jsonify,
    request,
    render_template,
    session,
    redirect,
    url_for
)

from dotenv import load_dotenv

from database import (
    get_db_connection,
    create_users_table,
    register_user,
    login_user,
    create_chat_tables,
    create_chat,
    get_user_chats,
    get_chat_messages,
    save_message,
    rename_chat,
    delete_chat,
    check_chat_owner,
    update_chat_title_from_message,
    get_or_create_google_user
)


# ---------------------------------
# LOAD ENVIRONMENT VARIABLES
# ---------------------------------

load_dotenv()


# ---------------------------------
# FLASK APPLICATION
# ---------------------------------

app = Flask(
    __name__,
    static_folder="public",
    static_url_path="/static"
)

app.secret_key = os.getenv("SECRET_KEY")
from authlib.integrations.flask_client import OAuth

oauth = OAuth(app)
print("GOOGLE CLIENT ID loaded:", bool(os.getenv("GOOGLE_CLIENT_ID")))
print("GOOGLE CLIENT SECRET loaded:", bool(os.getenv("GOOGLE_CLIENT_SECRET")))
oauth.register(
    name="google",
    client_id=os.getenv("GOOGLE_CLIENT_ID", "").strip(),
    client_secret=os.getenv("GOOGLE_CLIENT_SECRET", "").strip(),
    server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
    client_kwargs={
        "scope": "openid email profile"
    }
)

if not app.secret_key:
    raise RuntimeError("Please add SECRET_KEY to your .env file")


# ---------------------------------
# HOME PAGE
# ---------------------------------

@app.route("/")
def home():

    if session.get("user_id"):
        return redirect(url_for("chatbot"))

    return redirect(url_for("login"))


# ---------------------------------
# REGISTER
# ---------------------------------

@app.route("/register", methods=["GET", "POST"])
def register():

    if request.method == "GET":
        return render_template("register.html")

    data = request.get_json(silent=True) or {}

    username = data.get("username", "").strip()
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not username or not email or not password:
        return jsonify({
            "status": "error",
            "message": "All fields are required!"
        }), 400

    if "@" not in email or "." not in email.split("@")[-1]:
        return jsonify({
            "status": "error",
            "message": "Enter a valid email address!"
        }), 400

    if len(password) < 6:
        return jsonify({
            "status": "error",
            "message": "Password must contain at least 6 characters!"
        }), 400

    success = register_user(username, email, password)

    if success:
        return jsonify({
            "status": "success",
            "message": "Registration successful!"
        }), 201

    return jsonify({
        "status": "error",
        "message": "Email already exists or registration failed!"
    }), 400


# ---------------------------------
# LOGIN
# ---------------------------------

@app.route("/login", methods=["GET", "POST"])
def login():

    if request.method == "GET":

        if session.get("user_id"):
            return redirect(url_for("chatbot"))

        return render_template("login.html")

    data = request.get_json(silent=True) or {}

    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not email or not password:
        return jsonify({
            "status": "error",
            "message": "Email and password are required!"
        }), 400

    user = login_user(email, password)

    if user:

        session.clear()
        session["user_id"] = user["id"]
        session["username"] = user["username"]

        return jsonify({
            "status": "success",
            "message": "Login successful!",
            "user": user
        }), 200

    return jsonify({
        "status": "error",
        "message": "Invalid email or password!"
    }), 401


@app.route("/google/login")
def google_login():
    redirect_uri = "https://aichatbot-production-ff2f9015.up.railway.app/google/callback"
    return oauth.google.authorize_redirect(redirect_uri)


@app.route("/google/callback")
def google_callback():
    try:
        token = oauth.google.authorize_access_token()
        userinfo = token.get("userinfo")

        if not userinfo:
            userinfo = oauth.google.userinfo()

        google_id = userinfo["sub"]
        email = userinfo["email"]
        username = userinfo.get("name") or email.split("@")[0]

        user = get_or_create_google_user(
            google_id,
            email,
            username
        )

        session.clear()
        session["user_id"] = user["id"]
        session["username"] = user["username"]

        return redirect(url_for("chatbot"))

    except Exception as e:
        print("Google login error:", e)
        return redirect(url_for("login"))

# ---------------------------------
# CHATBOT PAGE
# ---------------------------------

@app.route("/chatbot")
def chatbot():

    if not session.get("user_id"):
        return redirect(url_for("login"))

    return render_template(
        "chatbot.html",
        username=session.get("username")
    )


# ---------------------------------
# LOGOUT
# ---------------------------------

@app.route("/logout", methods=["GET", "POST"])
def logout():

    session.clear()

    return jsonify({
        "status": "success",
        "message": "Logged out successfully!"
    })


# ---------------------------------
# GET LOGGED-IN USER
# ---------------------------------

def get_logged_in_user():

    return session.get("user_id")


# ---------------------------------
# TEST DATABASE
# ---------------------------------

@app.route("/test-db")
def test_database():

    connection = get_db_connection()

    if connection:

        connection.close()

        return jsonify({
            "status": "success",
            "message": "PostgreSQL connected successfully!"
        })

    return jsonify({
        "status": "error",
        "message": "Database connection failed!"
    }), 500


# ---------------------------------
# GET ALL USER CHATS
# ---------------------------------

@app.route("/api/chats", methods=["GET"])
def fetch_chats():

    user_id = get_logged_in_user()

    if not user_id:
        return jsonify({
            "status": "error",
            "message": "Please login first!"
        }), 401

    chats = get_user_chats(user_id)

    return jsonify({
        "status": "success",
        "chats": chats
    })


# ---------------------------------
# CREATE NEW CHAT
# ---------------------------------

@app.route("/api/chats", methods=["POST"])
def new_chat():

    user_id = get_logged_in_user()

    if not user_id:
        return jsonify({
            "status": "error",
            "message": "Please login first!"
        }), 401

    chat_id = create_chat(user_id)

    if chat_id:

        return jsonify({
            "status": "success",
            "message": "New chat created!",
            "chat_id": chat_id
        }), 201

    return jsonify({
        "status": "error",
        "message": "Unable to create chat!"
    }), 500


# ---------------------------------
# OPEN PREVIOUS CHAT
# ---------------------------------

@app.route("/api/chats/<int:chat_id>", methods=["GET"])
def open_chat(chat_id):

    user_id = get_logged_in_user()

    if not user_id:
        return jsonify({
            "status": "error",
            "message": "Please login first!"
        }), 401

    if not check_chat_owner(chat_id, user_id):
        return jsonify({
            "status": "error",
            "message": "Chat not found!"
        }), 404

    messages = get_chat_messages(chat_id, user_id)

    connection = get_db_connection()

    if connection is None:
        return jsonify({
            "status": "error",
            "message": "Database connection failed!"
        }), 500

    cursor = connection.cursor()

    try:

        cursor.execute("""
            SELECT title
            FROM chats
            WHERE id = %s AND user_id = %s
        """, (chat_id, user_id))

        chat = cursor.fetchone()

    finally:

        cursor.close()
        connection.close()

    if not chat:
        return jsonify({
            "status": "error",
            "message": "Chat not found!"
        }), 404

    return jsonify({
        "status": "success",
        "chat_id": chat_id,
        "title": chat[0],
        "messages": messages
    })


# ---------------------------------
# SEND MESSAGE TO OLLAMA
# ---------------------------------

@app.route(
    "/api/chats/<int:chat_id>/messages",
    methods=["POST"]
)
def send_message(chat_id):

    user_id = get_logged_in_user()

    if not user_id:
        return jsonify({
            "status": "error",
            "message": "Please login first!"
        }), 401

    if not check_chat_owner(chat_id, user_id):
        return jsonify({
            "status": "error",
            "message": "Chat not found!"
        }), 404

    data = request.get_json(silent=True) or {}

    prompt = data.get("message", "").strip()

    if not prompt:
        return jsonify({
            "status": "error",
            "message": "Please enter a message!"
        }), 400

    if len(prompt) > 10000:
        return jsonify({
            "status": "error",
            "message": "Message is too long!"
        }), 400

    # Get previous conversation
    previous_messages = get_chat_messages(chat_id, user_id)

    # Save user's message
    if not save_message(chat_id, "user", prompt):
        return jsonify({
            "status": "error",
            "message": "Unable to save your message!"
        }), 500

    # Generate title from first message
    if len(previous_messages) == 0:
        update_chat_title_from_message(
            chat_id,
            user_id,
            prompt
        )

    # Prepare conversation for Ollama
    conversation = []

    for message in previous_messages:
        conversation.append({
            "role": message["role"],
            "content": message["content"]
        })

    conversation.append({
        "role": "user",
        "content": prompt
    })

    # ---------------------------------
    # GET AI RESPONSE THROUGH NGROK
    # ---------------------------------

    try:

        ollama_url = os.getenv("OLLAMA_URL")
        ollama_username = os.getenv("OLLAMA_USERNAME")
        ollama_password = os.getenv("OLLAMA_PASSWORD")

        if not ollama_url or not ollama_username or not ollama_password:
            raise ValueError(
                "Ollama connection variables are missing"
            )

        response = requests.post(
            ollama_url.rstrip("/") + "/api/chat",
            auth=(
                ollama_username,
                ollama_password
            ),
            headers={
                "ngrok-skip-browser-warning": "true"
            },
            json={
                "model": "llama3.2:1b",
                "messages": conversation,
                "stream": False
            },
            timeout=180
        )

        response.raise_for_status()

        result = response.json()

        ai_response = result["message"]["content"]

    except requests.exceptions.Timeout:

        print("Ollama error: Request timed out")

        return jsonify({
            "status": "error",
            "message": "AI response timed out. Please try again."
        }), 504

    except Exception as e:

        print("Ollama error:", str(e))

        return jsonify({
            "status": "error",
            "message": "Unable to get AI response"
        }), 500

    # ---------------------------------
    # SAVE AI RESPONSE
    # ---------------------------------

    if not save_message(chat_id, "assistant", ai_response):
        return jsonify({
            "status": "error",
            "message": "AI responded, but saving the response failed."
        }), 500

    return jsonify({
        "status": "success",
        "user_message": prompt,
        "ai_response": ai_response
    })


# ---------------------------------
# RENAME CHAT
# ---------------------------------

@app.route("/api/chats/<int:chat_id>", methods=["PATCH"])
def update_chat_title(chat_id):

    user_id = get_logged_in_user()

    if not user_id:
        return jsonify({
            "status": "error",
            "message": "Please login first!"
        }), 401

    data = request.get_json(silent=True) or {}

    title = data.get("title", "").strip()

    if not title:
        return jsonify({
            "status": "error",
            "message": "Chat title is required!"
        }), 400

    if len(title) > 200:
        return jsonify({
            "status": "error",
            "message": "Title must be 200 characters or fewer!"
        }), 400

    success = rename_chat(chat_id, user_id, title)

    if success:
        return jsonify({
            "status": "success",
            "message": "Chat renamed successfully!"
        })

    return jsonify({
        "status": "error",
        "message": "Chat not found or rename failed!"
    }), 404


# ---------------------------------
# DELETE CHAT
# ---------------------------------

@app.route("/api/chats/<int:chat_id>", methods=["DELETE"])
def remove_chat(chat_id):

    user_id = get_logged_in_user()

    if not user_id:
        return jsonify({
            "status": "error",
            "message": "Please login first!"
        }), 401

    success = delete_chat(chat_id, user_id)

    if success:
        return jsonify({
            "status": "success",
            "message": "Chat deleted successfully!"
        })

    return jsonify({
        "status": "error",
        "message": "Chat not found or delete failed!"
    }), 404


# ---------------------------------
# DATABASE TABLE INITIALIZATION
# ---------------------------------

create_users_table()
create_chat_tables()


# ---------------------------------
# RUN APPLICATION
# ---------------------------------

if __name__ == "__main__":
    app.run(debug=True)

