
import os
import psycopg2
import bcrypt

from dotenv import load_dotenv
from psycopg2.extras import RealDictCursor

load_dotenv()


# ---------------------------------
# DATABASE CONNECTION
# ---------------------------------


def get_db_connection():
    database_url = os.getenv("DATABASE_URL")

    # Railway PostgreSQL connection
    if database_url:
        return psycopg2.connect(database_url)

    # Local PostgreSQL connection
    return psycopg2.connect(
        host=os.getenv("DB_HOST"),
        port=os.getenv("DB_PORT"),
        dbname=os.getenv("DB_NAME"),
        user=os.getenv("DB_USER"),
        password=os.getenv("DB_PASSWORD")
    )

# ---------------------------------
# CREATE USERS TABLE
# ---------------------------------

def create_users_table():

    connection = get_db_connection()

    if connection is None:
        return

    cursor = connection.cursor()

    try:

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                username VARCHAR(100) NOT NULL,
                email VARCHAR(150) UNIQUE NOT NULL,
                password VARCHAR(255) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        """)

        connection.commit()

        print("Users table created successfully!")

    except Exception as error:

        connection.rollback()
        print("Users table error:", error)

    finally:

        cursor.close()
        connection.close()


# ---------------------------------
# REGISTER USER
# ---------------------------------

def register_user(username, email, password):

    connection = get_db_connection()

    if connection is None:
        return False

    cursor = connection.cursor()

    try:

        hashed_password = bcrypt.hashpw(
            password.encode("utf-8"),
            bcrypt.gensalt()
        ).decode("utf-8")

        cursor.execute("""
            INSERT INTO users (username, email, password)
            VALUES (%s, %s, %s)
        """, (username, email, hashed_password))

        connection.commit()

        return True

    except psycopg2.IntegrityError:

        connection.rollback()
        return False

    except Exception as error:

        connection.rollback()
        print("Registration error:", error)
        return False

    finally:

        cursor.close()
        connection.close()


# ---------------------------------
# LOGIN USER
# ---------------------------------

def login_user(email, password):

    connection = get_db_connection()

    if connection is None:
        return None

    cursor = connection.cursor(cursor_factory=RealDictCursor)

    try:

        cursor.execute("""
            SELECT *
            FROM users
            WHERE email = %s
        """, (email,))

        user = cursor.fetchone()

        if user and bcrypt.checkpw(
            password.encode("utf-8"),
            user["password"].encode("utf-8")
        ):

            return {
                "id": user["id"],
                "username": user["username"],
                "email": user["email"]
            }

        return None

    except Exception as error:

        print("Login error:", error)
        return None

    finally:

        cursor.close()
        connection.close()


# ---------------------------------
# CREATE CHAT TABLES
# ---------------------------------

def create_chat_tables():

    connection = get_db_connection()

    if connection is None:
        return

    cursor = connection.cursor()

    try:

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS chats (
                id SERIAL PRIMARY KEY,
                user_id INTEGER REFERENCES users(id)
                    ON DELETE CASCADE,
                title VARCHAR(200) DEFAULT 'New Chat',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS messages (
                id SERIAL PRIMARY KEY,
                chat_id INTEGER REFERENCES chats(id)
                    ON DELETE CASCADE,
                role VARCHAR(20) NOT NULL
                    CHECK (role IN ('user', 'assistant')),
                content TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        """)

        connection.commit()

        print("Chat and message tables created successfully!")

    except Exception as error:

        connection.rollback()
        print("Chat tables error:", error)

    finally:

        cursor.close()
        connection.close()


# ---------------------------------
# CREATE NEW CHAT
# ---------------------------------

def create_chat(user_id):

    connection = get_db_connection()

    if connection is None:
        return None

    cursor = connection.cursor()

    try:

        cursor.execute("""
            INSERT INTO chats (user_id, title)
            VALUES (%s, %s)
            RETURNING id
        """, (user_id, "New Chat"))

        chat = cursor.fetchone()

        connection.commit()

        return chat[0]

    except Exception as error:

        connection.rollback()
        print("Create chat error:", error)
        return None

    finally:

        cursor.close()
        connection.close()


# ---------------------------------
# GET USER CHAT HISTORY
# ---------------------------------

def get_user_chats(user_id):

    connection = get_db_connection()

    if connection is None:
        return []

    cursor = connection.cursor(cursor_factory=RealDictCursor)

    try:

        cursor.execute("""
            SELECT id, title, created_at, updated_at
            FROM chats
            WHERE user_id = %s
            ORDER BY updated_at DESC, id DESC
        """, (user_id,))

        return [dict(chat) for chat in cursor.fetchall()]

    except Exception as error:

        print("Get chats error:", error)
        return []

    finally:

        cursor.close()
        connection.close()


# ---------------------------------
# GET CHAT MESSAGES
# ---------------------------------

def get_chat_messages(chat_id, user_id):

    connection = get_db_connection()

    if connection is None:
        return []

    cursor = connection.cursor(cursor_factory=RealDictCursor)

    try:

        cursor.execute("""
            SELECT
                messages.id,
                messages.role,
                messages.content,
                messages.created_at
            FROM messages
            INNER JOIN chats
                ON messages.chat_id = chats.id
            WHERE chats.id = %s
            AND chats.user_id = %s
            ORDER BY messages.created_at ASC, messages.id ASC
        """, (chat_id, user_id))

        return [dict(message) for message in cursor.fetchall()]

    except Exception as error:

        print("Get messages error:", error)
        return []

    finally:

        cursor.close()
        connection.close()


# ---------------------------------
# SAVE MESSAGE
# ---------------------------------

def save_message(chat_id, role, content):

    connection = get_db_connection()

    if connection is None:
        return False

    cursor = connection.cursor()

    try:

        cursor.execute("""
            INSERT INTO messages (chat_id, role, content)
            VALUES (%s, %s, %s)
        """, (chat_id, role, content))

        cursor.execute("""
            UPDATE chats
            SET updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
        """, (chat_id,))

        connection.commit()

        return True

    except Exception as error:

        connection.rollback()
        print("Save message error:", error)
        return False

    finally:

        cursor.close()
        connection.close()


# ---------------------------------
# RENAME CHAT
# ---------------------------------

def rename_chat(chat_id, user_id, title):

    connection = get_db_connection()

    if connection is None:
        return False

    cursor = connection.cursor()

    try:

        cursor.execute("""
            UPDATE chats
            SET title = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            AND user_id = %s
        """, (title, chat_id, user_id))

        success = cursor.rowcount > 0

        connection.commit()

        return success

    except Exception as error:

        connection.rollback()
        print("Rename chat error:", error)
        return False

    finally:

        cursor.close()
        connection.close()


# ---------------------------------
# DELETE CHAT
# ---------------------------------

def delete_chat(chat_id, user_id):

    connection = get_db_connection()

    if connection is None:
        return False

    cursor = connection.cursor()

    try:

        cursor.execute("""
            DELETE FROM chats
            WHERE id = %s
            AND user_id = %s
        """, (chat_id, user_id))

        success = cursor.rowcount > 0

        connection.commit()

        return success

    except Exception as error:

        connection.rollback()
        print("Delete chat error:", error)
        return False

    finally:

        cursor.close()
        connection.close()


# ---------------------------------
# CHECK CHAT OWNERSHIP
# ---------------------------------

def check_chat_owner(chat_id, user_id):

    connection = get_db_connection()

    if connection is None:
        return False

    cursor = connection.cursor()

    try:

        cursor.execute("""
            SELECT id
            FROM chats
            WHERE id = %s
            AND user_id = %s
        """, (chat_id, user_id))

        return cursor.fetchone() is not None

    except Exception as error:

        print("Chat ownership error:", error)
        return False

    finally:

        cursor.close()
        connection.close()


# ---------------------------------
# UPDATE CHAT TITLE FROM FIRST MESSAGE
# ---------------------------------

def update_chat_title_from_message(chat_id, user_id, title):

    connection = get_db_connection()

    if connection is None:
        return False

    cursor = connection.cursor()

    try:

        cursor.execute("""
            UPDATE chats
            SET title = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            AND user_id = %s
            AND title = 'New Chat'
        """, (title[:200], chat_id, user_id))

        connection.commit()

        return True

    except Exception as error:

        connection.rollback()
        print("Update title error:", error)
        return False

    finally:

        cursor.close()
        connection.close()

def get_or_create_google_user(google_id, email, username):
    conn = get_db_connection()

    try:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # Check whether this Google account already exists
        cur.execute(
            "SELECT * FROM users WHERE google_id = %s OR email = %s",
            (google_id, email)
        )
        user = cur.fetchone()

        if user:
            if not user["google_id"]:
                cur.execute(
                    "UPDATE users SET google_id = %s WHERE id = %s",
                    (google_id, user["id"])
                )
                conn.commit()

            return dict(user)

        # Create a new Google user
        cur.execute(
            """
            INSERT INTO users (username, email, google_id, password)
            VALUES (%s, %s, %s, NULL)
            RETURNING id, username, email, google_id
            """,
            (username, email, google_id)
        )

        user = cur.fetchone()
        conn.commit()

        return dict(user)

    except Exception:
        conn.rollback()
        raise

    finally:
        cur.close()
        conn.close()
