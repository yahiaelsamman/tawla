// Drives the Analyze mode in headless Chromium:
//   node web/tests/analysis_test.js OUT_DIR
// load a recorded game, review it, go back and try another move, edit a position,
// save/load round trip, and manual dice against the bot.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const fail = (m) => { console.error("FAIL:", m); process.exitCode = 1; };
(async () => {
  const out = process.argv[2] || ".";
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack || e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("dialog", (d) => d.accept());
  await page.goto("file://" + path.resolve(__dirname, "../index.html"));
  await page.waitForTimeout(300);
  await page.click("#tabAnalyze");
  await page.selectOption("#botLevel", "1");

  // 1. load a recorded game through the Save / load sheet
  const game = fs.readFileSync(path.join(__dirname, "data/sample_game.txt"), "utf8");
  await page.click("#exportBtn");
  await page.fill("#sheetText", game);
  await page.click("#sheetLoad");
  let st = await page.evaluate(() => { const G = window.__mahbusa.G; return { n: G.hist.length, over: G.over, winner: G.winner, pts: G.lastPoints, sheet: !document.getElementById("sheet").hidden }; });
  if (st.n !== 89 || !st.over || st.winner !== 1 || st.pts !== 1 || st.sheet) fail(`load: ${JSON.stringify(st)}`);

  // 2. review the whole game (1-ply for speed)
  await page.click("#reviewBtn");
  await page.waitForFunction(() => !window.__mahbusa.reviewing, null, { timeout: 120000 });
  const rev = await page.evaluate(() => ({ text: document.getElementById("reviewSummary").textContent, reviewed: window.__mahbusa.G.hist.filter((h) => h.review && !h.review.skip).length, notes: document.querySelectorAll("#log .note .chip, #log .ok").length }));
  if (!/Ivory: \d+ decisions/.test(rev.text) || !/Ebony: \d+ decisions/.test(rev.text) || rev.reviewed < 60 || rev.notes !== rev.reviewed) fail(`review: ${JSON.stringify(rev)}`);
  await page.screenshot({ path: path.join(out, "analysis_review.png") });

  // 3. click move 11 in the list: position before it, with its dice and the best moves
  await page.click('#log li[data-i="10"]');
  await page.waitForFunction(() => document.querySelectorAll("#bestList button").length > 0, null, { timeout: 30000 });
  st = await page.evaluate(() => { const G = window.__mahbusa.G; return { cursor: G.cursor, dice: G.dice, turn: G.turn, best: document.querySelectorAll("#bestList li").length, coach: document.getElementById("coach").textContent }; });
  if (st.cursor !== 10 || !st.dice || st.best < 1 || !/played/.test(st.coach)) fail(`jump: ${JSON.stringify(st)}`);
  // play the second-best move: replaces the rest of the game
  const nBest = await page.evaluate(() => document.querySelectorAll("#bestList button").length);
  await page.click(`#bestList button[data-k="${nBest > 1 ? 1 : 0}"]`);
  st = await page.evaluate(() => { const G = window.__mahbusa.G; return { n: G.hist.length, cursor: G.cursor, dice: G.dice }; });
  if (st.cursor !== 11 || st.dice !== null || (nBest > 1 && st.n !== 11)) fail(`branch: ${JSON.stringify(st)}`);
  // continue with typed dice and the Bot move button
  await page.click('#pad button[data-d="6"]'); await page.click('#pad button[data-d="5"]');
  st = await page.evaluate(() => window.__mahbusa.G.dice);
  if (!st || st[0] !== 6 || st[1] !== 5) fail(`pad dice: ${JSON.stringify(st)}`);
  if (await page.evaluate(() => window.__mahbusa.G.paths.length)) { await page.click("#botMoveBtn"); }
  st = await page.evaluate(() => window.__mahbusa.G.hist.length);
  if (st < 12) fail(`bot move: ${st}`);

  // 3b. undo: a step, then the dice, then a half-entered pair
  await page.click('#pad button[data-d="3"]'); await page.click('#pad button[data-d="2"]');
  let u = await page.evaluate(() => { const H = window.__mahbusa, G = H.G; const p = G.paths[0]; if (!p) return null; const [a, b] = p.steps[0]; const scr = (q) => (G.turn === 0 || q === 0 ? q : 25 - q); if (G.selected !== a) H.onPoint(scr(a)); H.onPoint(scr(b)); return { n: G.partial.length, label: document.getElementById("undoBtn").textContent }; });
  if (u && (u.n !== 1 || u.label !== "Undo step")) fail(`undo step setup: ${JSON.stringify(u)}`);
  await page.click("#undoBtn");
  u = await page.evaluate(() => ({ n: window.__mahbusa.G.partial.length, dice: window.__mahbusa.G.dice, label: document.getElementById("undoBtn").textContent }));
  if (u.n !== 0 || !u.dice || u.label !== "Undo dice") fail(`undo step: ${JSON.stringify(u)}`);
  await page.click("#undoBtn");
  u = await page.evaluate(() => ({ dice: window.__mahbusa.G.dice, pad: !document.getElementById("pad").hidden }));
  if (u.dice !== null || !u.pad) fail(`undo dice: ${JSON.stringify(u)}`);
  await page.click('#pad button[data-d="5"]');
  await page.click("#undoBtn");
  await page.click('#pad button[data-d="6"]'); await page.click('#pad button[data-d="1"]');
  u = await page.evaluate(() => window.__mahbusa.G.dice);
  if (!u || u[0] !== 6 || u[1] !== 1) fail(`undo pad: ${JSON.stringify(u)}`);
  await page.click("#undoBtn");

  // 4. back / forward
  await page.click("#backBtn");
  const c1 = await page.evaluate(() => window.__mahbusa.G.cursor);
  await page.click("#fwdBtn");
  const c2 = await page.evaluate(() => window.__mahbusa.G.cursor);
  if (c2 !== c1 + 1) fail(`back/forward: ${c1} -> ${c2}`);

  // 5. edit a position: empty board, a pin, finish, check the best moves appear
  // (on a phone-sized page, clicking points while editing must not scroll the page)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click("#editBtn");
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const p of [3, 9, 15, 21]) await page.evaluate((p) => window.__mahbusa.onPoint(p), p);
  const sy = await page.evaluate(() => window.scrollY);
  if (sy !== 0) fail(`page scrolled to ${sy}px while editing`);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.click("#edClearBtn");
  const clickPoint = (p) => page.evaluate((p) => window.__mahbusa.onPoint(p), p);
  await page.check('input[name="brush"][value="op"]');
  await clickPoint(5);                                   // lone ebony checker on ivory's 5
  await page.check('input[name="brush"][value="me"]');
  await clickPoint(5); await clickPoint(5);              // ivory pins it, two checkers on the pin
  for (let i = 0; i < 6; i++) await clickPoint(8);
  for (let i = 0; i < 7; i++) await clickPoint(13);
  await page.check('input[name="brush"][value="op"]');
  for (let i = 0; i < 10; i++) await clickPoint(20);
  for (let i = 0; i < 4; i++) await clickPoint(22);
  await page.check('input[name="brush"][value="erase"]');
  await clickPoint(22);                                  // remove one
  st = await page.evaluate(() => { const s = window.__mahbusa.G.pos; return { me: s.me, op: s.op, mpin: s.mpin }; });
  if (st.mpin !== (1 << 5) || st.me[5] !== 2 || st.op[20] !== 1 || st.me[0] !== 0 || st.op[0] !== 1 || st.op[3] !== 3) fail(`edit: ${JSON.stringify(st)}`);
  await page.click("#edDoneBtn");
  await page.click('#pad button[data-d="3"]'); await page.click('#pad button[data-d="1"]');
  await page.waitForFunction(() => document.querySelectorAll("#bestList button").length > 0, null, { timeout: 30000 });
  await page.screenshot({ path: path.join(out, "analysis_edit.png") });

  // 6. save / load round trip of the current record
  const text = await page.evaluate(() => window.__mahbusa.exportText());
  const again = await page.evaluate((t) => window.__mahbusa.exportText.call(null) === t, text);
  const rt = await page.evaluate((t) => { const A = window.__mahbusa.importText(t); return { n: A.hist.length, me: A.pos.me.join(), mpin: A.pos.mpin }; }, text);
  const cur = await page.evaluate(() => { const G = window.__mahbusa.G; return { n: G.hist.length, me: G.pos.me.join(), mpin: G.pos.mpin }; });
  if (!again || rt.n !== cur.n || rt.me !== cur.me || rt.mpin !== cur.mpin) fail(`round trip: ${JSON.stringify({ rt, cur })}`);

  // 7. play mode with manual dice: you and the bot
  await page.click("#tabPlay");
  await page.check("#manualDice");
  await page.click("#newBtn");
  for (let k = 0; k < 6; k++) {
    const g = await page.evaluate(() => { const G = window.__mahbusa.G; return { turn: G.turn, dice: G.dice, over: G.over, pad: !document.getElementById("pad").hidden }; });
    if (g.over) break;
    if (!g.pad && !g.dice) { await page.waitForTimeout(200); continue; }
    if (!g.dice) { await page.click('#pad button[data-d="4"]'); await page.click('#pad button[data-d="2"]'); await page.waitForTimeout(150); continue; }
    if (g.turn === 0) await page.evaluate(() => { const H = window.__mahbusa, G = H.G; const p = G.paths[0]; if (!p) return; for (const [a, b] of p.steps) { if (H.G.selected !== a) H.onPoint(a); H.onPoint(b); } if (H.G.dice) H.confirmMove(); });
    await page.waitForTimeout(150);
  }
  st = await page.evaluate(() => window.__mahbusa.G.log.filter((l) => /^Bot 4-2/.test(l.text)).length);
  if (st < 1) fail("manual dice: the bot never played the entered 4-2");
  await page.screenshot({ path: path.join(out, "play_manual.png") });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.click("#tabAnalyze");
  await page.screenshot({ path: path.join(out, "phone_analysis.png"), fullPage: true });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  if (wide > 390) fail(`horizontal scroll on a phone: ${wide}px`);
  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log(process.exitCode ? "analysis test FAILED" : "analysis test passed");
  await browser.close();
})();
