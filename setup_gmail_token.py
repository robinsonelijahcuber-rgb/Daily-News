"""
One-time Gmail OAuth setup.

Run this once to authorize Gmail access and write a fresh GMAIL_REFRESH_TOKEN to .env.

Usage:
    python setup_gmail_token.py

Requirements:
    pip install google-auth-oauthlib python-dotenv
    (already installed via Newsletter-agent)
"""

import json
import os
import re
from pathlib import Path

# Reuse credentials.json from Newsletter-agent (same Google Cloud project)
CREDENTIALS_FILE = Path("../Newsletter-agent/credentials.json")
TOKEN_FILE = Path(".token_temp.json")
ENV_FILE = Path(".env")
SCOPES = ["https://www.googleapis.com/auth/gmail.send"]


def main():
    if not CREDENTIALS_FILE.exists():
        print(f"ERROR: credentials.json not found at {CREDENTIALS_FILE}")
        return

    from google.oauth2.credentials import Credentials
    from google.auth.transport.requests import Request
    from google_auth_oauthlib.flow import InstalledAppFlow

    creds = None
    if TOKEN_FILE.exists():
        creds = Credentials.from_authorized_user_file(str(TOKEN_FILE), SCOPES)

    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            print("Refreshing existing token...")
            creds.refresh(Request())
        else:
            print("Opening browser for Gmail authorization...")
            flow = InstalledAppFlow.from_client_secrets_file(str(CREDENTIALS_FILE), SCOPES)
            creds = flow.run_local_server(port=0)

        TOKEN_FILE.write_text(creds.to_json())

    token_data = json.loads(TOKEN_FILE.read_text())
    refresh_token = token_data.get("refresh_token")

    if not refresh_token:
        print("ERROR: No refresh_token in the authorized credentials.")
        return

    # Update GMAIL_REFRESH_TOKEN in .env
    env_content = ENV_FILE.read_text()
    env_content = re.sub(
        r"^GMAIL_REFRESH_TOKEN=.*$",
        f"GMAIL_REFRESH_TOKEN={refresh_token}",
        env_content,
        flags=re.MULTILINE,
    )
    ENV_FILE.write_text(env_content)

    # Clean up temp token file
    TOKEN_FILE.unlink(missing_ok=True)

    print("Done! GMAIL_REFRESH_TOKEN updated in .env")
    print("Next: copy the new GMAIL_REFRESH_TOKEN value into Trigger.dev dashboard → Environment Variables")


if __name__ == "__main__":
    main()
