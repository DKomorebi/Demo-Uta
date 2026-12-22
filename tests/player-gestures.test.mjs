import test from "node:test";
import assert from "node:assert/strict";
import {
  isDownSwipe,
  isHorizontalSwipe,
  isUpSwipe,
  lockAxis,
  playerZoneAt,
  pointInRect,
  volumeDragSpan,
  volumeFromDrag,
} from "../src/lib/player-gestures.ts";

test("只有命中歌词文字矩形才进入歌词区，其余中间空白归为控制区", () => {
  const rects = [
    { left: 100, top: 300, right: 500, bottom: 360 },
    { left: 120, top: 520, right: 700, bottom: 560 },
  ];
  assert.equal(playerZoneAt(300, 330, rects), "lyrics");
  assert.equal(playerZoneAt(105, 340, rects), "lyrics");
  assert.equal(playerZoneAt(50, 330, rects), "control");
  assert.equal(playerZoneAt(300, 420, rects), "control");
  assert.equal(playerZoneAt(720, 540, rects), "control");
  assert.equal(playerZoneAt(86, 330, rects), "control");
  assert.equal(playerZoneAt(86, 330, rects, 20), "lyrics");
});

test("矩形命中包含边界与额外容差", () => {
  const rect = { left: 10, top: 20, right: 30, bottom: 40 };
  assert.equal(pointInRect(10, 20, rect), true);
  assert.equal(pointInRect(30, 40, rect), true);
  assert.equal(pointInRect(9, 20, rect), false);
  assert.equal(pointInRect(9, 20, rect, 1), true);
});

test("方向锁定与横滑/下滑阈值", () => {
  assert.equal(lockAxis(4, 3), null);
  assert.equal(lockAxis(20, 6), "x");
  assert.equal(lockAxis(6, -20), "y");
  assert.equal(isHorizontalSwipe(-80, 10), true);
  assert.equal(isHorizontalSwipe(-80, 70), false);
  assert.equal(isDownSwipe(70, 10), true);
  assert.equal(isDownSwipe(-70, 10), false);
  assert.equal(isDownSwipe(70, 80), false);
  assert.equal(isUpSwipe(-72, 0), true);
  assert.equal(isUpSwipe(-80, 60), true);
  assert.equal(isUpSwipe(-80, 70), false);
  assert.equal(isUpSwipe(-60, 0), false);
  assert.equal(isUpSwipe(80, 0), false);
});

test("上下滑动音量按起点计算并限制在 0 到 1", () => {
  const span = volumeDragSpan(800);
  assert.equal(volumeFromDrag(0.5, -span / 2, span), 1);
  assert.equal(volumeFromDrag(0.5, span / 2, span), 0);
  assert.ok(Math.abs(volumeFromDrag(0.5, -span / 4, span) - 0.75) < 1e-6);
});
