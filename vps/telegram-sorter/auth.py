import asyncio
import getpass
import json
import os
from telethon import TelegramClient
from telethon.errors import SessionPasswordNeededError

DATA_DIR = os.environ.get("DATA_DIR", "/data")
CONFIG_PATH = os.path.join(DATA_DIR, "telegram_config.json")
SESSION_PATH = os.path.join(DATA_DIR, "phoenix_telegram")

os.makedirs(DATA_DIR, exist_ok=True)


def load_or_prompt_config() -> dict:
    cfg = {}
    if os.path.exists(CONFIG_PATH):
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                cfg = json.load(f)
        except Exception:
            cfg = {}

    if not cfg.get("api_id") or not cfg.get("api_hash"):
        print("\nGet your free API ID & API Hash at: https://my.telegram.org -> API development tools\n")
        api_id_raw = input("Enter Telegram API ID (numbers): ").strip()
        api_hash = input("Enter Telegram API Hash: ").strip()
        cfg["api_id"] = int(api_id_raw)
        cfg["api_hash"] = api_hash

    if not cfg.get("gemini_api_key"):
        gem = input("Optional Gemini API Key for smart AI sorting (or press Enter to skip): ").strip()
        if gem:
            cfg["gemini_api_key"] = gem

    with open(CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)
    os.chmod(CONFIG_PATH, 0o600)
    return cfg


async def main() -> None:
    cfg = load_or_prompt_config()
    client = TelegramClient(SESSION_PATH, int(cfg["api_id"]), str(cfg["api_hash"]))
    await client.connect()

    if not await client.is_user_authorized():
        print("\n=== 1-TAP TELEGRAM LOGIN ===")
        print("Copy the tg://login link below, paste it into Safari on your iPhone,")
        print("and tap Open -> Confirm in Telegram! (Refreshes automatically every 30s)\n")

        qr_login = await client.qr_login()
        while True:
            print(f"\n>>> {qr_login.url}\n", flush=True)
            try:
                await qr_login.wait(timeout=30)
                break
            except asyncio.TimeoutError:
                print("Token expired — generating a fresh link...", flush=True)
                await qr_login.recreate()
            except SessionPasswordNeededError:
                pw = getpass.getpass("Enter your Telegram 2FA Cloud Password: ")
                await client.sign_in(password=pw)
                break

    me = await client.get_me()
    print(f"\nLogged into Telegram as: {me.first_name} (@{me.username or 'no-username'})")
    print("Session saved privately on phoenix-vm! You can now sync your Saved Messages Instagram links.")
    await client.disconnect()


if __name__ == "__main__":
    asyncio.run(main())
