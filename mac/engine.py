"""Private stdin/stdout bridge for the desktop apps; no listening socket."""
import json
import os
import sqlite3
import sys
from datetime import date
from pathlib import Path

import flight


def check_parent(conn, payload):
    row = conn.execute("SELECT parent_pin FROM profile WHERE id='child-1'").fetchone()
    if not row or str(payload.get("pin") or "") != row[0]:
        raise ValueError("家长密码不正确。")


def serve(conn, request):
    path = request["url"]
    payload = request.get("payload")
    if path == "/setup":
        pin = request.get("pin", "")
        if not 4 <= len(pin) <= 12 or not pin.isascii() or not pin.isdigit():
            raise ValueError("请设置 4 到 12 位数字密码。")
        conn.execute("INSERT OR IGNORE INTO profile VALUES ('child-1', '宝贝', ?)", (pin,))
        return {"ok": True}
    if path == "/api/parent/auth":
        check_parent(conn, payload)
        return {"ok": True}
    if path != "/api/flight":
        raise ValueError("无法识别的操作。")
    day = date.today().isoformat()
    if payload is None:
        return flight.state(conn, day)
    return flight.change(conn, payload, day, check_parent)


def run(directory):
    os.umask(0o077)
    directory.mkdir(exist_ok=True, parents=True)
    conn = sqlite3.connect(directory / "flight.db")
    conn.row_factory = sqlite3.Row
    with conn:
        conn.execute("CREATE TABLE IF NOT EXISTS profile(id TEXT PRIMARY KEY,name TEXT NOT NULL,parent_pin TEXT NOT NULL)")
        flight.setup(conn)
    if not conn.execute("SELECT 1 FROM profile WHERE id='child-1'").fetchone():
        print('{"setup":true}', flush=True)
    else:
        print('{"setup":false}', flush=True)
    for line in sys.stdin:
        try:
            with conn:
                result = serve(conn, json.loads(line))
        except ValueError as error:
            result = {"error": str(error)}
        except sqlite3.Error:
            result = {"error": "游戏存档暂时不可用，请稍后再试。"}
        print(json.dumps(result, ensure_ascii=False), flush=True)
    conn.close()


if __name__ == "__main__":
    run(Path(sys.argv[1]))
