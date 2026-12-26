import sqlite3
import unittest
from unittest.mock import patch

import flight
from mac import engine


class FlightTests(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.addCleanup(self.conn.close)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("CREATE TABLE profile(id TEXT, parent_pin TEXT)")
        self.conn.execute("INSERT INTO profile VALUES ('child-1','test')")
        flight.setup(self.conn)
        self.conn.commit()
        self.day = "2026-12-12"
        self.game = flight.state(self.conn, self.day)

    def change(self, action, **extras):
        payload = {"action": action, "version": self.game["version"], **extras}
        with self.conn:
            self.game = flight.change(self.conn, payload, self.day, engine.check_parent)
        return self.game["turns"][0] if self.game["turns"] else None

    def roll(self, dice):
        with patch("flight.random.randint", return_value=dice):
            return self.change("roll")

    def configure(self, key, **values):
        config = {k: self.game[k] for k in ("tiles", "items")}
        config["items"][key].update(values)
        return self.change("configure", pin="test", config=config)

    def test_upgrade_and_old_turns(self):
        with self.conn:
            self.conn.execute("ALTER TABLE flight_game DROP COLUMN config")
            self.conn.execute("ALTER TABLE flight_turn DROP COLUMN snapshot")
            self.conn.execute("ALTER TABLE flight_turn DROP COLUMN amount")
            self.conn.execute("UPDATE flight_game SET daily=8,minutes=17,stars=6,position=3")
            self.conn.execute("INSERT INTO flight_turn(kind,status) VALUES ('five','owed')")
            self.conn.execute("""INSERT INTO flight_turn(kind,status,deadline,duration)
                                 VALUES ('math','active',7777,600)""")
            flight.setup(self.conn)
            flight.setup(self.conn)
        game = flight.state(self.conn, self.day)
        self.assertEqual(game["tiles"], flight.TILES)
        self.assertEqual((game["daily"],game["stars"],game["position"],game["money"]), (8,6,3,5))
        self.assertEqual(game["items"]["math"]["timer"],17)
        self.assertEqual(game["turns"][0]["deadline"],7777)
        self.assertEqual(game["turns"][0]["duration"],600)
        self.assertEqual(game["turns"][1]["item"]["title"],"奖励五元")

    def test_independent_task_controls_and_snapshot(self):
        self.configure("math",timer=None,review=False,stars=4,title="数一数")
        task = self.roll(3)
        self.assertIsNone(task["duration"])
        self.assertIsNone(task["deadline"])
        self.configure("math",timer=12,review=True,stars=3,title="写作业")
        completed = self.change("submit",id=task["id"])
        self.assertEqual(completed["item"]["title"],"数一数")
        self.assertEqual(completed["status"],"done")
        self.assertEqual(self.game["stars"],4)
        self.configure("english",timer=6,stars=0)
        timed = self.roll(2)
        self.assertEqual(timed["duration"],360)
        self.change("submit",id=timed["id"])
        self.change("approve",pin="test",id=timed["id"])
        self.assertEqual(self.game["stars"],4)

    def test_reward_snapshot_and_restore(self):
        self.configure("five",amount=15,title="新奖励")
        reward = self.roll(6)
        self.change("restore",pin="test")
        self.assertEqual(self.game["items"]["five"]["amount"],5)
        redeemed = self.change("redeem",pin="test",id=reward["id"])
        self.assertEqual(redeemed["item"]["title"],"新奖励")
        self.assertEqual(self.game["money"],15)
        self.assertEqual(self.game["used"],1)

    def test_bad_config_rejected(self):
        for action in ("configure","restore"):
            with self.assertRaisesRegex(ValueError,"密码"):
                self.change(action,config=flight.defaults())
        for bad in ({"timer":0},{"timer":61},{"stars":-1},{"enabled":False},{"icon":"oops"}):
            config=flight.defaults()
            config["items"]["read"].update(bad)
            with self.assertRaises(ValueError):
                self.change("configure",pin="test",config=config)
        self.assertEqual(flight.state(self.conn,self.day)["items"],flight.defaults()["items"])

    def test_math_clock_and_resubmission(self):
        self.change("settings", pin="test", daily=3, minutes=5)
        with patch("flight.time.time", return_value=1000):
            task = self.roll(3)
        self.assertEqual(task["kind"], "math")
        self.assertAlmostEqual(task["deadline"], 1302.28)
        with self.assertRaises(ValueError):
            self.roll(1)
        self.change("submit", id=task["id"])
        with self.assertRaises(ValueError):
            self.change("approve", id=task["id"])
        retry = self.change("reject", id=task["id"], pin="test")
        self.assertEqual(task["deadline"], retry["deadline"])
        self.change("submit", id=task["id"])
        self.change("approve", id=task["id"], pin="test")
        with self.assertRaises(ValueError):
            self.change("approve", id=task["id"], pin="test")
        self.assertEqual(self.game["stars"], 1)
        self.assertEqual(self.game["used"], 1)

    def test_rewards_back_and_daily_reset(self):
        self.roll(4)
        self.assertEqual(self.game["position"], 2)
        self.assertEqual(self.game["money"], 0)
        reward = self.roll(4)
        self.assertEqual(self.game["money"], 5)
        with self.assertRaises(ValueError):
            self.change("redeem", id=reward["id"], pin="bad")
        self.change("redeem", id=reward["id"], pin="test")
        self.assertEqual(self.game["turns"][0]["status"], "redeemed")
        self.roll(2)
        self.assertEqual(self.game["stars"], 1)
        with self.assertRaises(ValueError):
            self.roll(1)
        self.day = "2026-12-13"
        self.roll(4)
        self.assertEqual(self.game["used"], 1)
        self.assertEqual(self.game["money"], 6)

    def test_wrap_and_duplicate(self):
        with self.conn:
            self.conn.execute("UPDATE flight_game SET position=23,distance=23")
        self.roll(1)
        self.assertEqual(self.game["position"], 0)
        with self.assertRaises(ValueError):
            self.change("roll", version=0)
        self.assertEqual(self.game["distance"], 24)
        self.assertEqual(len(self.game["turns"]), 1)

    def test_skip_and_exercise(self):
        task = self.roll(5)
        with self.assertRaises(ValueError):
            self.change("skip", id=task["id"])
        self.change("skip", id=task["id"], pin="test")
        exercise = self.roll(5)
        self.assertEqual(exercise["kind"], "push")
        self.assertEqual(self.change("submit", id=exercise["id"])["status"], "done")
        self.assertEqual(self.game["stars"], 0)
