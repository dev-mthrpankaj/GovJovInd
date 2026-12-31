const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../JS/listing-rows.js");
const t = L.parse("2026-12-31");

test("an old result that was only edited today stays below a newer result", () => {
  const rows = [
    { title: "old", resultDate: "2026-09-07", updatedAt: "2026-12-31", resultLink: "https://a.gov.in/x" },
    { title: "new", resultDate: "2026-12-30", updatedAt: "2026-12-30", resultLink: "https://a.gov.in/y" },
  ];
  assert.deepEqual(L.sortLatest("result", rows, t).map((r) => r.title), ["new", "old"]);
});

test("a job keeps the day of its last update", () => {
  const rows = [
    { title: "a", startDate: "2026-12-01", lastDate: "2027-01-20", updatedAt: "2026-12-31" },
    { title: "b", startDate: "2026-12-20", lastDate: "2027-01-20", updatedAt: "2026-12-20" },
  ];
  assert.deepEqual(L.sortLatest("jobs", rows, t).map((r) => r.title), ["a", "b"]);
});
