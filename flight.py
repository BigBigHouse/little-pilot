"""Single-player island board. All transitions are serialized by SQLite."""
import json
import random
import re
import time
from datetime import date, datetime, timedelta


TILES = [
    "port", "read", "one", "math", "back2", "english", "five",
    "clean", "star", "read", "push", "math", "one",
    "english", "back3", "clean", "five", "math", "star",
    "read", "one", "push", "english", "one",
]
PARENT = {"approve", "reject", "skip", "redeem", "settings", "configure", "restore"}
TASKS = {"task", "challenge"}
ICONS = {"read", "math", "english", "clean", "one", "five", "star", "push", "back"}


def defaults(minutes=10):
    def entry(icon, label, title, tip, category, mode="task", *, timer=None,
              review=True, stars=1, amount=0, steps=0):
        return dict(icon=icon, label=label, title=title, tip=tip, category=category,
                    mode=mode, timer=timer, review=review and mode in TASKS,
                    stars=stars if mode in TASKS or mode == "star" else 0,
                    amount=amount, steps=steps, enabled=True)

    reward = "已放入我的奖励，请家长线下兑现。"
    items = {
        "port": entry("port", "出发", "回到出发点", "新的一圈，继续探索吧！", "起点", "port"),
        "read": entry("read", "读文章", "读五篇文章", "选喜欢的文章，读完后和家人分享一个小发现。", "阅读"),
        "math": entry("math", "数学题", "写一页数学题", "准备好纸和笔，认真算，不着急。", "数学", timer=minutes),
        "english": entry("english", "读英语", "读一篇英语", "选一篇英文小故事，大声读出来吧！", "英语"),
        "clean": entry("clean", "做家务", "做家务", "试试收拾玩具，或者把自己的书桌整理干净。", "家务"),
        "one": entry("one", "奖1元", "奖励一元", reward, "奖励", "cash", amount=1),
        "five": entry("five", "奖5元", "奖励五元", reward, "奖励", "cash", amount=5),
        "star": entry("star", "加1星", "收获一颗星", "星星已经加入你的收藏！", "奖励", "star"),
        "push": entry("push", "小运动", "做一个俯卧撑", "请家长陪你做，可以扶墙做。不舒服就休息，让家长跳过。",
                      "运动", "challenge", review=False, stars=0),
        "back2": entry("back", "退2步", "后退 2 步", "遇到一阵逆风，飞机已经退回两格。", "移动", "back", steps=2),
        "back3": entry("back", "退3步", "后退 3 步", "遇到一阵逆风，飞机已经退回三格。", "移动", "back", steps=3),
    }
    return {"tiles": TILES.copy(), "items": items}


def validate_config(config):
    if not isinstance(config, dict):
        raise ValueError("请检查棋盘配置。")
    items, tiles = config.get("items"), config.get("tiles")
    if not isinstance(items, dict) or not 2 <= len(items) <= 100 or "port" not in items:
        raise ValueError("请保留起点和至少一项内容，最多 100 项。")
    if not isinstance(tiles, list) or len(tiles) != 24 or tiles[0] != "port":
        raise ValueError("棋盘应为 24 格，第一格为起点。")
    clean = {"port": defaults()["items"]["port"]}
    for key, item in items.items():
        if key == "port":
            continue
        if not re.fullmatch(r"(?:read|math|english|clean|one|five|star|push|back[23]|custom_[0-9a-f]+)", key) or not isinstance(item, dict):
            raise ValueError("无效的任务编号。")
        mode = item.get("mode")
        if mode not in ("task", "challenge", "cash", "item", "star", "back"):
            raise ValueError("请选择有效类型。")
        if not isinstance(item.get("icon"), str) or item["icon"] not in ICONS:
            raise ValueError("请选择有效图标。")
        for field, limit in (("title", 32), ("label", 4), ("tip", 120), ("category", 12)):
            value = item.get(field)
            if not isinstance(value, str) or len(value) > limit or (field != "tip" and not value.strip()):
                raise ValueError("请检查名称、简称、说明和分类。")
        if type(item.get("review")) is not bool or type(item.get("enabled")) is not bool:
            raise ValueError("请检查确认方式和启用状态。")
        timer = item.get("timer")
        if timer is not None and (mode not in TASKS or type(timer) is not int or not 1 <= timer <= 60):
            raise ValueError("倒计时应为 1 至 60 分钟。")
        for field, low, high in (("stars", int(mode == "star"), 99 if mode in TASKS | {"star"} else 0),
                                 ("amount", int(mode == "cash"), 999 if mode == "cash" else 0),
                                 ("steps", int(mode == "back"), 6 if mode == "back" else 0)):
            if type(item.get(field)) is not int or not low <= item[field] <= high:
                raise ValueError("请检查星星、金额或后退步数。")
        clean[key] = {field: item[field] for field in clean["port"]}
    if any(not isinstance(k, str) or k == "port" or k not in clean or not clean[k]["enabled"] for k in tiles[1:]):
        raise ValueError("请先替换棋盘中已停用或删除的内容。")
    return {"tiles": tiles, "items": clean}


def setup(conn):
    conn.execute("""CREATE TABLE IF NOT EXISTS flight_game (
        id INTEGER PRIMARY KEY, version INTEGER DEFAULT 0, position INTEGER DEFAULT 0,
        day TEXT DEFAULT '', used INTEGER DEFAULT 0, daily INTEGER DEFAULT 3,
        minutes INTEGER DEFAULT 10, stars INTEGER DEFAULT 0, distance INTEGER DEFAULT 0
    )""")
    conn.execute("INSERT OR IGNORE INTO flight_game (id) VALUES (1)")
    conn.execute("""CREATE TABLE IF NOT EXISTS flight_turn (
        id INTEGER PRIMARY KEY, day TEXT, dice INTEGER, tile INTEGER,
        kind TEXT, status TEXT, deadline REAL, duration INTEGER
    )""")
    # Preserve the existing board and freeze historical outcomes on first upgrade.
    if "config" not in {r[1] for r in conn.execute("PRAGMA table_info(flight_game)")}:
        conn.execute("ALTER TABLE flight_game ADD COLUMN config TEXT")
        conn.execute("ALTER TABLE flight_turn ADD COLUMN snapshot TEXT")
        conn.execute("ALTER TABLE flight_turn ADD COLUMN amount INTEGER DEFAULT 0")
        config = defaults(conn.execute("SELECT minutes FROM flight_game WHERE id=1").fetchone()[0])
        conn.execute("UPDATE flight_game SET config=?", (json.dumps(config),))
        for key, item in config["items"].items():
            conn.execute("UPDATE flight_turn SET snapshot=?,amount=? WHERE kind=?",
                         (json.dumps(item), item["amount"], key))


def state(conn, day):
    game = dict(conn.execute("SELECT * FROM flight_game WHERE id=1").fetchone())
    if game["day"] != day:
        game.update(day=day, used=0)
    game["turns"] = [dict(row) for row in conn.execute("""
        SELECT * FROM flight_turn
        WHERE id IN (SELECT id FROM flight_turn ORDER BY id DESC LIMIT 50)
           OR status IN ('active','submitted','owed')
        ORDER BY id DESC""")]
    game.update(json.loads(game.pop("config")))
    # An older desktop build may still append turns to the shared Mac database.
    for turn in game["turns"]:
        snapshot = turn.pop("snapshot")
        turn["item"] = json.loads(snapshot) if snapshot else defaults()["items"][turn["kind"]]
        turn["amount"] = turn["item"]["amount"]
    game["money"] = conn.execute("""SELECT coalesce(sum(CASE WHEN snapshot IS NOT NULL
        THEN amount WHEN kind='five' THEN 5 WHEN kind='one' THEN 1 ELSE 0 END),0)
        FROM flight_turn""").fetchone()[0]
    midnight = datetime.combine(date.today() + timedelta(days=1), datetime.min.time())
    game.update(now=time.time(), resetAt=midnight.timestamp())
    return game


def roll(conn, game):
    if game["used"] >= game["daily"]:
        raise ValueError("今天的飞行次数用完了，明天再来吧！")
    if any(t["status"] == "active" for t in game["turns"]):
        raise ValueError("先完成当前挑战吧！")
    dice = random.randint(1, 6)
    tile = (game["position"] + dice) % len(TILES)
    kind = game["tiles"][tile]
    item = game["items"][kind]
    mode = item["mode"]
    move = dice - item["steps"]
    status = "done"
    if mode in TASKS:
        status = "active"
    elif mode in ("cash", "item"):
        status = "owed"
    duration = deadline = None
    if item["timer"]:
        duration = item["timer"] * 60
        # Include the dice spin and each hop, so animation costs no practice time.
        deadline = time.time() + 1.5 + dice * .26 + duration
    conn.execute("""INSERT INTO flight_turn(day,dice,tile,kind,status,deadline,duration,snapshot,amount)
                    VALUES (?,?,?,?,?,?,?,?,?)""",
                 (game["day"], dice, tile, kind, status, deadline, duration, json.dumps(item), item["amount"]))
    conn.execute("""UPDATE flight_game SET position=?, day=?, used=?, stars=stars+?,
                    distance=max(0,distance+?) WHERE id=1""",
                 ((game["position"] + move) % len(TILES), game["day"],
                  game["used"] + 1, item["stars"] if mode == "star" else 0, move))


def change(conn, payload, day, check_parent):
    conn.execute("BEGIN IMMEDIATE")
    action = payload.get("action")
    if action in PARENT:
        check_parent(conn, payload)
    game = state(conn, day)
    if game["version"] != payload.get("version"):
        raise ValueError("进度已更新，请刷新后再试。")
    if action == "roll":
        roll(conn, game)
    elif action in ("configure", "restore"):
        config = defaults() if action == "restore" else validate_config(payload.get("config"))
        conn.execute("UPDATE flight_game SET config=? WHERE id=1", (json.dumps(config),))
    elif action == "settings":
        daily, minutes = payload.get("daily"), payload.get("minutes", game["minutes"])
        if not all(type(v) is int and 1 <= v <= 60 for v in (daily, minutes)):
            raise ValueError("请填写 1 到 60 之间的整数。")
        conn.execute("UPDATE flight_game SET daily=?,minutes=? WHERE id=1", (daily, minutes))
        math = game["items"].get("math")
        if "minutes" in payload and math and math["mode"] in TASKS:
            math["timer"] = minutes
            conn.execute("UPDATE flight_game SET config=?", (json.dumps({"items":game["items"], "tiles":game["tiles"]}),))
    else:
        turn = next((t for t in game["turns"] if t["id"] == payload.get("id")), None)
        if not turn:
            raise ValueError("没有找到这次飞行。")
        transitions = {
            ("active", "submit"): "submitted" if turn["item"]["review"] else "done",
            ("active", "skip"): "skipped",
            ("submitted", "skip"): "skipped",
            ("submitted", "approve"): "approved",
            ("submitted", "reject"): "active",
            ("owed", "redeem"): "redeemed",
        }
        status = transitions.get((turn["status"], action))
        if not status:
            raise ValueError("这条记录已经处理过啦。")
        conn.execute("UPDATE flight_turn SET status=? WHERE id=?", (status, turn["id"]))
        if status in ("approved", "done"):
            conn.execute("UPDATE flight_game SET stars=stars+? WHERE id=1", (turn["item"]["stars"],))
    conn.execute("UPDATE flight_game SET version=version+1 WHERE id=1")
    result = state(conn, day)
    conn.commit()
    return result
