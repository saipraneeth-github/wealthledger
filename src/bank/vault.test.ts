import { expect, test } from "vitest";
import { derive, open, seal } from "./vault";

test("locker uses a non-exportable key and detects tampering and incorrect passphrases", async () => {
  const salt = "ab".repeat(16);
  const key = await derive("test fixture only", salt);
  expect(key.extractable).toBe(false);
  const contents = { example: { statement: "synthetic" } };
  const box = await seal(key, salt, contents);
  expect(JSON.stringify(box)).not.toContain("synthetic");
  expect((await seal(key, salt, contents)).iv).not.toBe(box.iv);
  expect(await open(key, box)).toEqual(contents);
  await expect(
    open(await derive("wrong test input", salt), box),
  ).rejects.toThrow();
  await expect(
    open(key, {
      ...box,
      data: (box.data[0] === "0" ? "1" : "0") + box.data.slice(1),
    }),
  ).rejects.toThrow();
});
