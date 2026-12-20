import { createECDH, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_TEST_MESSAGE,
  MAX_NOTIFICATIONS,
  isRelativeUrl,
  selectDue,
  toPushPayload,
  validateSchedule,
  validateSubscribeRequest,
  validateSubscription,
  validateTestMessage,
  type Result,
  type ScheduledNotification,
} from "../src/schedule";

const NOW = Date.UTC(2026, 11, 21, 8, 0, 0);
const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** A notification-shaped object; overrides may be deliberately invalid. */
function item(overrides: Record<string, unknown> = {}): ScheduledNotification {
  return {
    id: "n1",
    at: NOW + HOUR,
    title: "Hydrate",
    body: "2 litres today 💧",
    ...overrides,
  } as ScheduledNotification;
}

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`expected ok, got: ${result.error}`);
  return result.value;
}

function error(result: Result<unknown>): string {
  if (result.ok) throw new Error("expected validation to fail");
  return result.error;
}

// ---------------------------------------------------------------------------
// validateSchedule
// ---------------------------------------------------------------------------

describe("validateSchedule", () => {
  it("accepts a valid schedule and returns it sorted by time", () => {
    const result = value(
      validateSchedule(
        {
          notifications: [
            item({
              id: "evening",
              at: NOW + 10 * HOUR,
              tag: "evening",
              url: "/today",
              data: { habit: "read" },
            }),
            item({ id: "morning", at: NOW + 2 * HOUR }),
          ],
        },
        NOW,
      ),
    );
    expect(result.map((n) => n.id)).toEqual(["morning", "evening"]);
    expect(result[1]).toEqual({
      id: "evening",
      at: NOW + 10 * HOUR,
      title: "Hydrate",
      body: "2 litres today 💧",
      tag: "evening",
      url: "/today",
      data: { habit: "read" },
    });
    expect(result[0]).not.toHaveProperty("tag");
    expect(result[0]).not.toHaveProperty("url");
  });

  it("accepts an empty schedule (clears pending reminders)", () => {
    expect(value(validateSchedule({ notifications: [] }, NOW))).toEqual([]);
  });

  it("drops items more than 2 minutes in the past but keeps recent ones", () => {
    const result = value(
      validateSchedule(
        {
          notifications: [
            item({ id: "old", at: NOW - 5 * MIN }),
            item({ id: "edge", at: NOW - 2 * MIN }),
            item({ id: "just-missed", at: NOW - 1 * MIN }),
            item({ id: "future", at: NOW + MIN }),
          ],
        },
        NOW,
      ),
    );
    expect(result.map((n) => n.id)).toEqual(["edge", "just-missed", "future"]);
  });

  it("rejects items more than 15 days ahead", () => {
    expect(
      value(validateSchedule({ notifications: [item({ at: NOW + 15 * DAY })] }, NOW)),
    ).toHaveLength(1);
    expect(
      error(validateSchedule({ notifications: [item({ at: NOW + 15 * DAY + 1 })] }, NOW)),
    ).toMatch(/15 days/);
  });

  it(`allows at most ${MAX_NOTIFICATIONS} items`, () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => item({ id: `n${i}`, at: NOW + (i + 1) * MIN }));
    expect(value(validateSchedule({ notifications: many(64) }, NOW))).toHaveLength(64);
    expect(error(validateSchedule({ notifications: many(65) }, NOW))).toMatch(/At most 64/);
  });

  it("enforces title and body limits (counting emoji as one character)", () => {
    expect(
      value(validateSchedule({ notifications: [item({ title: "🌹".repeat(120) })] }, NOW)),
    ).toHaveLength(1);
    expect(
      error(validateSchedule({ notifications: [item({ title: "a".repeat(121) })] }, NOW)),
    ).toMatch(/title/);
    expect(error(validateSchedule({ notifications: [item({ title: "  " })] }, NOW))).toMatch(
      /title/,
    );
    expect(error(validateSchedule({ notifications: [item({ title: 42 })] }, NOW))).toMatch(/title/);
    expect(
      value(validateSchedule({ notifications: [item({ body: "b".repeat(300) })] }, NOW)),
    ).toHaveLength(1);
    expect(value(validateSchedule({ notifications: [item({ body: "" })] }, NOW))).toHaveLength(1);
    expect(
      error(validateSchedule({ notifications: [item({ body: "b".repeat(301) })] }, NOW)),
    ).toMatch(/body/);
  });

  it("only accepts same-origin relative URLs", () => {
    for (const url of ["/", "/today", "./habits/water", "?tab=week", "/report?week=51#share"]) {
      expect(value(validateSchedule({ notifications: [item({ url })] }, NOW))[0]!.url).toBe(url);
    }
    for (const url of [
      "https://evil.example",
      "//evil.example",
      "javascript:alert(1)",
      "today",
      "/\\evil.example",
      "\\\\evil",
    ]) {
      expect(error(validateSchedule({ notifications: [item({ url })] }, NOW))).toMatch(/url/);
    }
  });

  it("rejects malformed items", () => {
    const bad: Record<string, unknown>[] = [
      { id: "" },
      { id: "x".repeat(65) },
      { at: "tomorrow" },
      { at: Number.NaN },
      { data: [1, 2, 3] },
      { data: { blob: "x".repeat(2000) } },
      { tag: "t".repeat(65) },
    ];
    for (const overrides of bad) {
      expect(validateSchedule({ notifications: [item(overrides)] }, NOW).ok).toBe(false);
    }
    expect(validateSchedule({ notifications: ["nope"] }, NOW).ok).toBe(false);
  });

  it("rejects duplicate ids", () => {
    expect(
      error(
        validateSchedule(
          { notifications: [item({ id: "a" }), item({ id: "a", at: NOW + 2 * HOUR })] },
          NOW,
        ),
      ),
    ).toMatch(/duplicated/);
  });

  it("rejects payloads too large to fit in one push message", () => {
    const huge = item({
      title: "🌹".repeat(120),
      body: "🌸".repeat(300),
      url: "/" + "€".repeat(511), // 3 bytes each in UTF-8
      data: { note: "n".repeat(1000) },
    });
    expect(error(validateSchedule({ notifications: [huge] }, NOW))).toMatch(/too large/);
  });

  it("rejects bodies that aren't { notifications: [] }", () => {
    for (const body of [null, [], "x", {}, { notifications: {} }]) {
      expect(validateSchedule(body, NOW).ok).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// selectDue
// ---------------------------------------------------------------------------

describe("selectDue", () => {
  const n = (id: string, at: number, tag?: string): ScheduledNotification => ({
    id,
    at,
    title: id,
    body: "",
    ...(tag ? { tag } : {}),
  });

  it("sends everything due within 30 seconds and keeps the rest", () => {
    const schedule = [
      n("later", NOW + HOUR),
      n("now", NOW),
      n("soon", NOW + 30 * SEC),
      n("not-yet", NOW + 30 * SEC + 1),
    ];
    const { due, remaining, dropped, nextAt } = selectDue(schedule, NOW);
    expect(due.map((x) => x.id)).toEqual(["now", "soon"]);
    expect(remaining.map((x) => x.id)).toEqual(["not-yet", "later"]);
    expect(dropped).toEqual([]);
    expect(nextAt).toBe(NOW + 30 * SEC + 1);
  });

  it("still sends slightly late reminders but drops ones more than 3 hours stale", () => {
    const schedule = [
      n("stale", NOW - 3 * HOUR - 1),
      n("late", NOW - 3 * HOUR),
      n("recent", NOW - 10 * MIN),
    ];
    const { due, dropped, nextAt } = selectDue(schedule, NOW);
    expect(due.map((x) => x.id)).toEqual(["late", "recent"]);
    expect(dropped.map((x) => x.id)).toEqual(["stale"]);
    expect(nextAt).toBeNull();
  });

  it("sends only the newest due reminder per tag", () => {
    const schedule = [
      n("evening-1", NOW - 2 * HOUR, "evening"),
      n("evening-2", NOW - 1 * HOUR, "evening"),
      n("untagged-1", NOW - 2 * HOUR),
      n("untagged-2", NOW - 1 * HOUR),
      n("evening-3", NOW + DAY, "evening"),
    ];
    const { due, remaining, dropped } = selectDue(schedule, NOW);
    expect(due.map((x) => x.id)).toEqual(["untagged-1", "evening-2", "untagged-2"]);
    expect(dropped.map((x) => x.id)).toEqual(["evening-1"]);
    expect(remaining.map((x) => x.id)).toEqual(["evening-3"]);
  });

  it("handles an empty schedule and does not mutate its input", () => {
    expect(selectDue([], NOW)).toEqual({ due: [], remaining: [], dropped: [], nextAt: null });
    const schedule = [n("b", NOW + 2 * HOUR), n("a", NOW + HOUR)];
    const copy = structuredClone(schedule);
    selectDue(schedule, NOW);
    expect(schedule).toEqual(copy);
  });
});

// ---------------------------------------------------------------------------
// Other validators
// ---------------------------------------------------------------------------

describe("isRelativeUrl", () => {
  it("classifies URLs", () => {
    expect(isRelativeUrl("/")).toBe(true);
    expect(isRelativeUrl("./x")).toBe(true);
    expect(isRelativeUrl("?a=1")).toBe(true);
    expect(isRelativeUrl("//x.com")).toBe(false);
    expect(isRelativeUrl("/\\x.com")).toBe(false);
    expect(isRelativeUrl("/a\nb")).toBe(false);
    expect(isRelativeUrl("data:text/html,hi")).toBe(false);
    expect(isRelativeUrl("../up")).toBe(false);
  });
});

describe("validateSubscription / validateSubscribeRequest", () => {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const keys = {
    p256dh: ecdh.getPublicKey().toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  };

  it("accepts real push service endpoints and canonicalises keys to base64url", () => {
    const sub = value(
      validateSubscription({
        endpoint: "https://web.push.apple.com/abc",
        keys: {
          p256dh: Buffer.from(keys.p256dh, "base64url").toString("base64"),
          auth: keys.auth + "==",
        },
      }),
    );
    expect(sub).toEqual({ endpoint: "https://web.push.apple.com/abc", keys });
    expect(
      validateSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/xyz", keys }).ok,
    ).toBe(true);
  });

  it("rejects unknown hosts, plain http and malformed keys", () => {
    expect(error(validateSubscription({ endpoint: "https://evil.example/push", keys }))).toMatch(
      /push service/,
    );
    expect(error(validateSubscription({ endpoint: "http://fcm.googleapis.com/x", keys }))).toMatch(
      /https/,
    );
    expect(error(validateSubscription({ endpoint: "not a url", keys }))).toMatch(/URL/);
    expect(
      validateSubscription({
        endpoint: "https://fcm.googleapis.com/x",
        keys: { ...keys, auth: "AAAA" },
      }).ok,
    ).toBe(false);
    expect(
      validateSubscription({
        endpoint: "https://fcm.googleapis.com/x",
        keys: { ...keys, p256dh: "AAAA" },
      }).ok,
    ).toBe(false);
    expect(validateSubscription({ endpoint: "https://fcm.googleapis.com/x" }).ok).toBe(false);
  });

  it("validates the optional time zone and passes id/token through", () => {
    const subscription = { endpoint: "https://web.push.apple.com/abc", keys };
    const req = value(
      validateSubscribeRequest({ subscription, tz: "Europe/London", id: "i", token: "t" }),
    );
    expect(req).toMatchObject({ tz: "Europe/London", id: "i", token: "t" });
    expect(error(validateSubscribeRequest({ subscription, tz: "Mars/Olympus_Mons" }))).toMatch(
      /tz/,
    );
    expect(validateSubscribeRequest({}).ok).toBe(false);
  });
});

describe("validateTestMessage", () => {
  it("defaults, overrides and limits", () => {
    expect(value(validateTestMessage(undefined))).toEqual(DEFAULT_TEST_MESSAGE);
    expect(value(validateTestMessage({ body: "Hi" }))).toEqual({
      title: DEFAULT_TEST_MESSAGE.title,
      body: "Hi",
    });
    expect(validateTestMessage({ title: "x".repeat(121) }).ok).toBe(false);
    expect(validateTestMessage("hello").ok).toBe(false);
  });
});

describe("toPushPayload", () => {
  it("carries exactly title, body, tag, url and data", () => {
    expect(toPushPayload(item({ tag: "t", url: "/x", data: { a: 1 } }))).toEqual({
      title: "Hydrate",
      body: "2 litres today 💧",
      tag: "t",
      url: "/x",
      data: { a: 1 },
    });
    expect(JSON.stringify(toPushPayload(item()))).toBe(
      '{"title":"Hydrate","body":"2 litres today 💧"}',
    );
  });
});
