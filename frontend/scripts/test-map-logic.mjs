/**
 * The map's two dangerous rules, tested without a browser.
 *
 * Run with: node scripts/test-map-logic.mjs
 *
 * The modules under test are TypeScript with no React in them, so this
 * compiles just those two files and exercises them directly. The race test is
 * the one that matters: a slow, older answer must never replace a newer one.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import test from "node:test";

const out = mkdtempSync(path.join(tmpdir(), "maplogic-"));
execFileSync(
  "npx",
  [
    "tsc",
    "lib/latest.ts",
    "lib/nearby.ts",
    "--outDir",
    out,
    "--module",
    "commonjs",
    "--target",
    "es2022",
    "--moduleResolution",
    "node",
    "--skipLibCheck",
  ],
  { stdio: "inherit", cwd: process.cwd() },
);
const require = createRequire(import.meta.url);
const { LatestGate, newerFix } = require(path.join(out, "latest.js"));
const { withinRadius, radiusFor, nextRadius, hasPoint } = require(path.join(out, "nearby.js"));

const CAIRO = { lat: 30.0444, lng: 31.2357 };
const ASYUT = { lat: 27.1811, lng: 31.1839 };
const task = (id, lat, lng) => ({ id, pickup_lat: String(lat), pickup_lng: String(lng) });

test("an older response that lands last cannot replace a newer one", async () => {
  const gate = new LatestGate();
  let shown = ["what the page loaded with"];
  const respond = (token, value, delay) =>
    new Promise((resolve) => {
      setTimeout(() => {
        if (gate.accept(token)) shown = value;
        resolve();
      }, delay);
    });

  const olderRequest = gate.begin();
  const newerRequest = gate.begin();
  //: The newer request answers first, the older one answers 40 ms later.
  await Promise.all([respond(olderRequest, ["from the older request"], 40), respond(newerRequest, ["from the newer request"], 5)]);

  assert.deepEqual(shown, ["from the newer request"]);
});

test("the newest response still lands", () => {
  const gate = new LatestGate();
  const token = gate.begin();
  assert.equal(gate.accept(token), true);
});

test("a fix taken earlier but delivered later does not move the map back", () => {
  const early = { lat: 30.0, lng: 31.2, accuracy: 20, at: 1_000 };
  const late = { lat: 27.18, lng: 31.18, accuracy: 20, at: 2_000 };
  assert.equal(newerFix(early, late), late);
  //: the older fix arrives after the newer one: keep the newer one
  assert.equal(newerFix(late, early), late);
});

test("the count and the pins are the same set, and both follow the position", () => {
  const tasks = [
    task(1, 30.05, 31.24),
    task(2, 30.06, 31.25),
    task(3, 27.18, 31.18),
    task(4, 27.19, 31.17),
  ];
  const atCairo = withinRadius(tasks, CAIRO, 5);
  const atAsyut = withinRadius(tasks, ASYUT, 5);
  assert.deepEqual(atCairo.map((t) => t.id), [1, 2]);
  assert.deepEqual(atAsyut.map((t) => t.id), [3, 4]);
  //: no position, nothing claimed
  assert.deepEqual(withinRadius(tasks, null, 5), []);
});

test("the radius starts from what is available, not from a fixed 5 km", () => {
  const far = [task(9, 30.13, 31.24)]; // ~9.5 km from Cairo
  assert.equal(radiusFor(far, CAIRO, 5), 10);
  const near = [task(1, 30.05, 31.24)];
  assert.equal(radiusFor(near, CAIRO, 5), 5);
  const nothing = [task(2, 27.18, 31.18)]; // Asyut, ~330 km away
  assert.equal(radiusFor(nothing, CAIRO, 5), 100);
  //: a radius the person widened by hand is never taken back
  assert.equal(radiusFor(near, CAIRO, 25), 25);
});

test("a task without a real point is never counted or drawn", () => {
  assert.equal(hasPoint({ pickup_lat: null, pickup_lng: null }), false);
  assert.equal(hasPoint({ pickup_lat: "", pickup_lng: "" }), false);
  assert.equal(hasPoint({ pickup_lat: "abc", pickup_lng: "31.2" }), false);
  assert.equal(hasPoint({ pickup_lat: "30.05", pickup_lng: "31.24" }), true);
  assert.equal(withinRadius([{ pickup_lat: null, pickup_lng: null }], CAIRO, 5).length, 0);
});

test("widening walks the ladder and stops at the widest rung", () => {
  assert.equal(nextRadius(5), 10);
  assert.equal(nextRadius(10), 25);
  assert.equal(nextRadius(100), 100);
});
