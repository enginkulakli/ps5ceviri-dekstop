const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { once } = require("node:events");
const { createServer } = require("node:net");
const { setTimeout: delay } = require("node:timers/promises");
const path = require("node:path");
const { decode, crop, Ocr, width, height } = require("../desktop/frames.cjs");
const { V3Runtime } = require("../desktop/v3.cjs");

const runtimeDir = process.env.PS5_TEST_RUNTIME ?? path.resolve("runtime-bin");
const core = () => new V3Runtime(runtimeDir, process.env.PS5_TEST_JAVA ?? "java");

async function fixtureImage() {
  const fixture = readFileSync(path.join(__dirname, "fixtures/subtitle.h264"));
  let first;
  let failure;
  const decoder = decode(process.env.PS5_TEST_FFMPEG ?? "ffmpeg",
    (image) => { first ??= image; }, (error) => { failure = error; });
  decoder.input.end(fixture);
  await once(decoder.process, "close");
  assert.equal(failure, undefined);
  assert.ok(first, "FFmpeg returned no decoded image");
  return first;
}

async function socketPort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test("decode H.264, crop and run real OCR before V3 accepts the English line", { timeout: 30000 }, async (t) => {
  const v3 = core();
  const ocr = new Ocr();
  try {
    const image = await fixtureImage();
    const options = { mode: "subtitle", ocrRegion: { x: 0, y: .72, w: 1, h: .28 }, exclusions: [] };
    await v3.call("configure", { options });
    const start = performance.now();
    const frame = await ocr.read(image, options);
    const coldMs = Math.round(performance.now() - start);
    assert.equal(frame.width, 1280);
    const words = frame.groups.flat().map((line) => line.text).join(" ");
    assert.equal(words, "GET TO THE BOAT");
    const warm = performance.now();
    const next = await ocr.read(image, options);
    t.diagnostic(`Synthetic H.264 OCR: 15/15 characters, cold ${coldMs} ms, warm ${Math.round(performance.now() - warm)} ms`);
    await v3.call("frame", frame);
    const result = await v3.call("frame", next);
    assert.deepEqual(result.sources, [{ text: "GET TO THE BOAT", key: "GET TO THE BOAT" }]);
    assert.equal(result.scanMs, 180);
    const glossary = await v3.call("glossary", { text: "Get to OLD MINE.", terms: [{ source: "Old Mine", target: "Eski Maden" }] });
    assert.equal(glossary.find((part) => part.protected).text, "Eski Maden");
  } finally {
    await ocr.stop();
    v3.stop();
  }
});

test("subtitle crop masks only the intersecting HUD pixels in frame coordinates", () => {
  const image = Buffer.alloc(width * height, 128);
  const result = crop(image, false, { x: .25, y: .5, w: .5, h: .5 }, [{ x: .5, y: .75, w: .4, h: .25 }]);
  assert.deepEqual([result.width, result.height], [640, 360]);
  assert.equal(result.pixels[179 * 640 + 639], 128);
  assert.equal(result.pixels[180 * 640 + 319], 128);
  assert.equal(result.pixels[180 * 640 + 320], 0);
  assert.equal(result.pixels.at(-1), 0);
  assert.equal(image.at(-1), 128);
});

test("V3 WebSocket sends UTF-8, refreshes, replays on reconnect and clears", { timeout: 12000 }, async () => {
  const v3 = core();
  let tv;
  try {
    const port = await socketPort();
    assert.equal((await v3.call("tvStart", { port, allowedIp: "127.0.0.1" })).running, true);
    const connect = async () => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}`);
      const messages = [];
      socket.addEventListener("message", (event) => messages.push(JSON.parse(event.data)));
      await once(socket, "open");
      socket.send('{"type":"hello","subtitleVersion":2}');
      socket.send('{"type":"hello","subtitleVersion":3}');
      return { socket, messages };
    };
    const wait = async (predicate) => {
      for (let i = 0; i < 80 && !predicate(); i++) await delay(20);
      assert(predicate());
    };
    tv = await connect();
    await wait(() => tv.messages.length === 0);
    await v3.call("configure", { options: { clearDelayMs: 1800 } });
    const frame = { width: 1280, height: 200, groups: [[
      { text: "Follow the lantern.", confidence: .95, box: [490, 110, 790, 139] },
    ]] };
    await v3.call("frame", frame);
    const translations = { "Follow the lantern.": "Feneri takip et." };
    await v3.call("tick", { translations });
    await wait(() => tv.messages.some((message) => message.text === "Feneri takip et."));
    await delay(900);
    await v3.call("frame", frame);
    await v3.call("tick", { translations });
    await wait(() => tv.messages.some((message) => message.type === "refresh"));
    tv.socket.close();
    tv = await connect();
    await wait(() => tv.messages.some((message) => message.text === "Feneri takip et."));
    await v3.call("clear");
    await wait(() => tv.messages.some((message) => message.text === ""));
    assert.equal((await v3.call("tvStatus")).clients.length, 1);
    await v3.call("tvStop");
  } finally {
    tv?.socket.close();
    v3.stop();
  }
});

test("V3 spatial stream is opt-in and preserves normalized geometry", { timeout: 10000 }, async () => {
  const v3 = core();
  let tv;
  try {
    const port = await socketPort();
    await v3.call("tvStart", { port, allowedIp: "127.0.0.1" });
    tv = new WebSocket(`ws://127.0.0.1:${port}`);
    const packets = [];
    tv.addEventListener("message", (event) => packets.push(JSON.parse(event.data)));
    await once(tv, "open");
    tv.send('{"type":"hello","subtitleVersion":3}');
    for (let i = 0; i < 40 && !(await v3.call("tvStatus")).overlayClients; i++) await delay(20);
    assert.equal((await v3.call("tvStatus")).overlayClients, 1);
    await v3.call("configure", { options: { mode: "fullscreen" } });
    const frame = { width: 1280, height: 720, luma: Buffer.alloc(96 * 54).toString("base64"),
      groups: [[{ text: "Follow the lantern.", confidence: .95, box: [490, 580, 790, 620] }]] };
    await v3.call("frame", frame);
    await v3.call("tick", { translations: { "Follow the lantern.": "Feneri takip et." } });
    for (let i = 0; i < 40 && !packets.some((p) => p.type === "overlay"); i++) await delay(20);
    const overlay = packets.find((p) => p.type === "overlay");
    assert.equal(overlay.frameWidth, 1280);
    assert.equal(overlay.frameHeight, 720);
    assert.equal(overlay.blocks[0].text, "Feneri takip et.");
    assert.ok(overlay.blocks[0].x >= 0 && overlay.blocks[0].x + overlay.blocks[0].w <= 1);
    assert.ok(overlay.blocks[0].ttlMs > 0);
  } finally { tv?.close(); v3.stop(); }
});

test("headless H.264 fixture reaches the TV through OCR and the V3 archive without an API call", { timeout: 20000 }, async (t) => {
  const { Archive } = require("../desktop/archive.cjs");
  const { Live, archiveKey, optionsFrom } = require("../desktop/live.cjs");
  const v3 = core();
  const archive = new Archive(":memory:");
  const options = optionsFrom({ engine: "google_cloud", confirmations: 1 });
  const live = new Live({ ffmpeg: process.env.PS5_TEST_FFMPEG ?? "ffmpeg", v3, archive,
    translator: { modelState: "empty", translate: async () => { throw new Error("unexpected API call"); } },
  });
  let tv;
  try {
    const port = await socketPort();
    await v3.call("tvStart", { port, allowedIp: "127.0.0.1" });
    tv = new WebSocket(`ws://127.0.0.1:${port}`);
    const packets = [];
    tv.addEventListener("message", (event) => packets.push(JSON.parse(event.data)));
    await once(tv, "open");
    const english = "GET TO THE BOAT";
    archive.store(archiveKey(options, english, english), "Tekneye git.");
    await live.start(options);
    let firstCaptionMs;
    const start = performance.now();
    tv.addEventListener("message", (event) => {
      if (JSON.parse(event.data).text === "Tekneye git.") firstCaptionMs ??= Math.round(performance.now() - start);
    });
    live.feed(readFileSync(path.join(__dirname, "fixtures", "subtitle.h264")));
    live.decoder.input.end();
    for (let i = 0; i < 120 && !packets.some((p) => p.text === "Tekneye git."); i++) await delay(40);
    assert.ok(packets.some((p) => p.text === "Tekneye git."), JSON.stringify(live.snapshot()));
    assert.equal(archive.usage("google_cloud").daily.requests, 0);
    assert.match(live.preview(), /^data:image\/png;base64,/);
    t.diagnostic(`Synthetic H.264 → cold OCR → SQLite → WebSocket: ${firstCaptionMs} ms to first subtitle; 0 API calls`);
  } finally {
    live.stop();
    await live.ocr.stop();
    tv?.close();
    v3.stop();
    archive.db.close();
  }
});

test("V3.2.2 starts at the first plausible reading and publishes confirmed translations in TV order", { timeout: 15000 }, async (t) => {
  const { Archive } = require("../desktop/archive.cjs");
  const { Live } = require("../desktop/live.cjs");
  const v3 = core();
  const archive = new Archive(":memory:");
  const requests = new Map();
  const calls = [];
  const live = new Live({ ffmpeg: "ffmpeg", v3, archive, ocr: { read: async (frame) => frame },
    translator: { modelState: "empty", translate: (source) => {
      calls.push(source);
      return new Promise((resolve) => requests.set(source, resolve));
    } },
  });
  let tv;
  const wait = async (predicate) => {
    for (let i = 0; i < 120 && !predicate(); i++) await delay(10);
    assert.ok(predicate());
  };
  const read = async (text, confidence = .95) => {
    await delay(55);
    await live.read({ width: 1280, height: 200, groups: [[{ text, confidence, box: [490, 110, 790, 139] }]] });
  };
  try {
    const port = await socketPort();
    await v3.call("tvStart", { port, allowedIp: "127.0.0.1" });
    tv = new WebSocket(`ws://127.0.0.1:${port}`);
    const captions = [];
    tv.addEventListener("message", (event) => {
      const { text } = JSON.parse(event.data);
      if (text) captions.push(text);
    });
    await once(tv, "open");
    tv.send('{"type":"hello","subtitleVersion":2}');
    await live.start({ engine: "google_cloud", ocrIntervalMs: 50, clearDelayMs: 5000 });
    assert.equal(live.interval, 50);
    const old = "Follow the lantern east.";
    await read(old);
    await wait(() => requests.has(old));

    await read("Go now!");
    await wait(() => requests.has("Go now!"));
    requests.get("Go now!")("Şimdi git!");
    await wait(() => captions.length === 1);
    requests.get(old)("Doğuya git.");
    await wait(() => live.cache.has(old));
    await read("Go now!");
    const following = [
      ["Go back!", "Geri dön!"],
      ["The light is still on.", "Işık hâlâ açık."],
      ["The night is still on.", "Gece devam ediyor."],
      ["Take the wide path home.", "Eve geniş yoldan git."],
    ];
    for (const [source, translated] of following) {
      await read(source);
      await wait(() => requests.has(source));
      requests.get(source)(translated);
      await wait(() => captions.includes(translated));
      if (source === "The light is still on.") {
        await read("The lignt is still on.", .55);
        assert.equal(live.snapshot().english, source);
      }
    }
    const candidate = "Take the side path home.";
    const result = "Eve yan yoldan git.";
    await read(candidate, .55);
    await wait(() => requests.has(candidate));
    requests.get(candidate)(result);
    await wait(() => live.cache.has(candidate));
    assert.equal(live.snapshot().turkish, "Eve geniş yoldan git.");
    await read(candidate, .55);
    await wait(() => captions.includes(result));
    assert.deepEqual(captions, ["Şimdi git!", ...following.map(([, translated]) => translated), result]);
    assert.deepEqual(calls, [old, "Go now!", ...following.map(([source]) => source), candidate]);
    t.diagnostic("Synthetic OCR readings: 2/2 short lines shown, 0 duplicate requests, 0 false suppressions, 0 stale sends");
  } finally {
    live.stop();
    tv?.close();
    v3.stop();
    archive.db.close();
  }
});

test("a busy 50 ms OCR worker drops frames without queuing a second read", async () => {
  const { Live } = require("../desktop/live.cjs");
  const scans = [];
  let finish;
  const live = new Live({ ffmpeg: "ffmpeg", archive: { revision: 0 },
    v3: { available: true, call: async () => ({ sources: [], scanMs: 50, caption: "" }) },
    translator: { modelState: "ready" },
    ocr: { read: (image) => {
      scans.push(image);
      return new Promise((resolve) => { finish = resolve; });
    } },
  });
  try {
    await live.start({ ocrIntervalMs: 50 });
    const first = live.read("first");
    await delay(60);
    await live.read("busy");
    finish({});
    await first;
    assert.deepEqual(scans, ["first"]);
    assert.equal(live.snapshot().ocrBusyDrops, 1);
    const next = live.read("latest");
    finish({});
    await next;
    assert.deepEqual(scans, ["first", "latest"]);
    assert.equal(live.snapshot().ocrReads, 2);
  } finally { live.stop(); }
});
