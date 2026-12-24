import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CLOSE_DELAY, OPEN_DELAY, placeNote, previewTimer } from "@/reading/previewTimer";

let log: string[];
let held: boolean;
let t: ReturnType<typeof previewTimer<string>>;
const pass = (ms: number) => vi.advanceTimersByTime(ms);

beforeEach(() => {
  vi.useFakeTimers();
  log = [];
  held = false;
  t = previewTimer<string>({ open: (n) => log.push(n), close: () => log.push("closed"), held: () => held });
});
afterEach(() => void vi.useRealTimers());

test("a number opens once the pointer has rested on it", () => {
  t.pointer("1");
  pass(OPEN_DELAY - 1);
  expect(log).toEqual([]);
  pass(1);
  expect(log).toEqual(["1"]);
});

test("a number the pointer only passes doesn't open", () => {
  t.pointer("1");
  pass(OPEN_DELAY - 1);
  t.pointer(undefined);
  pass(1000);
  expect(log).toEqual([]);
  expect(t.shown()).toBeUndefined();
});

test("it stays while the pointer is on the number or in the preview, and closes while the pointer moves elsewhere", () => {
  t.pointer("1");
  pass(OPEN_DELAY);
  t.pointer(undefined);
  pass(CLOSE_DELAY - 1);
  t.pointer("preview");
  pass(1000);
  expect(log).toEqual(["1"]);
  for (let i = 0; i < 3; i++) {
    t.pointer(undefined);
    pass(CLOSE_DELAY / 3);
  }
  expect(log).toEqual(["1", "closed"]);
});

test("the focus opens at once and keeps it open without the pointer", () => {
  t.focus("1");
  expect(log).toEqual(["1"]);
  t.pointer(undefined);
  t.focus("preview");
  pass(1000);
  expect(log).toEqual(["1"]);
  t.focus(undefined);
  pass(CLOSE_DELAY);
  expect(log).toEqual(["1", "closed"]);
});

test("the focus going elsewhere doesn't stop the number under the pointer from opening", () => {
  t.pointer("1");
  t.focus(undefined);
  pass(OPEN_DELAY);
  expect(log).toEqual(["1"]);
});

test("another number takes the place of the one that shows", () => {
  t.focus("1");
  t.pointer("2");
  pass(OPEN_DELAY);
  expect(log).toEqual(["1", "2"]);
  expect(t.shown()).toBe("2");
});

test("selected text holds it open; hiding closes it and forgets a number that was about to open", () => {
  held = true;
  t.focus("1");
  t.focus(undefined);
  pass(1000);
  expect(log).toEqual(["1"]);
  t.pointer("2");
  t.hide();
  pass(1000);
  expect(log).toEqual(["1", "closed"]);
});

const VIEW = { left: 200, top: 50, right: 1000, bottom: 650 };
const number = (left: number, top: number) => ({ left, top, right: left + 10, bottom: top + 20 });

test("the preview goes below its number, inside the reading area, and above near its end", () => {
  const size = vi.fn((width: number, height: number) => ({ width, height }));
  expect(placeNote(number(600, 100), VIEW, [], size)).toEqual({ left: 415, top: 126, side: "below" });
  expect(size).toHaveBeenLastCalledWith(380, 280);
  expect(placeNote(number(210, 100), VIEW, [], size).left).toBe(208);
  expect(placeNote(number(600, 600), VIEW, [], size)).toMatchObject({ top: 314, side: "above" });
});

test("in a low reading area it takes the height there is beside the number", () => {
  const size = vi.fn((width: number, height: number) => ({ width, height }));
  const { top, side } = placeNote(number(600, 100), { ...VIEW, bottom: 300 }, [], size);
  expect(size).toHaveBeenLastCalledWith(380, 166);
  expect([top, side]).toEqual([126, "below"]);
});
