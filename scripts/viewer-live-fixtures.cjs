const assert = require('node:assert/strict');
const { mkdir, writeFile } = require('node:fs/promises');
const { join, resolve } = require('node:path');

const origin = 'http://localhost:8889';
const database = 'https://viewer-db.test';
const apiPath = '/.netlify/functions/legion-api';
const gift = { id: 'fixture-gift', name: 'Copper Laurel', cost_denarii: 17, category: 'common', is_active: true, duration_seconds: 4 };
const creator = { id: 'fixture-creator', user_email: 'host@example.test', display_name: 'Fixture Host', payouts_enabled: true };
const guest = { seat_index: 2, occupant_email: 'guest@example.test', occupant_name: 'Fixture Guest' };
const usage = `Viewer browser smoke test (fixtures only; no real sessions, payments, or WebRTC).

Run the server and Chromium in a loopback-only network namespace with a clean
environment, from an unlinked scratch copy without functions or credentials.
Start the fixture-configured dev server there:
  VITE_ENABLE_MOCK_AUTH=true VITE_SUPABASE_URL=${database} VITE_SUPABASE_ANON_KEY=fixture-only /opt/buildhome/node-deps/node_modules/.bin/netlify dev --port 8889
Then run in another terminal:
  mkdir -p /tmp/pw && ln -sfn /opt/buildhome/node-deps/agent-runner-deps/node_modules /tmp/pw/node_modules
  NODE_PATH=/tmp/pw/node_modules node scripts/viewer-live-fixtures.cjs

Only after all assertions pass, viewer-fixture-*.png files are written to
docs/audit (override the directory with VIEWER_SCREENSHOT_DIR).
The test uses a canvas video track, simulated room settings and simulated gift
receipts. The panel's creator profile is held back until the hidden viewer
player is playing, so the host tile must attach an already-playing stream.
The test does not cover remote media/audio, realtime delivery, or backend
persistence.`;

const zegoFixture = `
  let roomId;
  let canvas;
  let stream;
  let frameTimer;
  export default {
    async initialize() {},
    onRoomEvent() { return () => {}; },
    async loginRoom(id) { roomId = id; },
    getRoomId() { return roomId; },
    async playRemoteStream(id) {
      if (id !== roomId) throw new Error('Unknown fixture room');
      canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 90;
      const painter = canvas.getContext('2d');
      let frame = 0;
      frameTimer = setInterval(() => {
        painter.fillStyle = frame++ % 2 ? '#a56b2a' : '#64401d';
        painter.fillRect(0, 0, 160, 90);
      }, 100);
      stream = canvas.captureStream(10);
      return stream;
    },
    getRemoteStreamById(id) { return id === roomId ? stream : undefined; },
    async leave() {
      clearInterval(frameTimer);
      stream?.getTracks().forEach(track => track.stop());
      roomId = canvas = stream = undefined;
    },
  };
`;

async function inFixture(browser, mode, run) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const stream = {
    id: `fixture-${mode}`, stream_type: mode, status: 'live', title: `Fixture ${mode}`,
    creator_id: creator.id, creator_email: creator.user_email, viewer_count: 3,
    started_at: new Date().toISOString(),
  };
  const state = { seats: 4, balance: 110, roomReads: [], creatorReleasedAfterPlayback: false, sendCalls: [], unexpectedWrites: [], pageErrors: [] };

  try {
    await context.addInitScript(() => {
      window.__legionSessionStarted = true;
      localStorage.setItem('ll_onboarded', 'true');
      localStorage.setItem('ll_last_reward_claimed', new Date().toISOString().slice(0, 10));
    });
    await context.routeWebSocket('**/*', socket => socket.onMessage(() => {}));
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      const reply = (json, status = 200) => route.fulfill({ status, json });

      if (url.origin === origin && url.pathname === apiPath && method === 'POST') {
        const { functionName, params } = request.postDataJSON();
        switch (functionName) {
          case 'generateZegoToken':
            if (params.roomId === stream.id && params.role === 'audience') {
              return reply({ appId: 1, token: 'simulated-media', userId: params.userId });
            }
            break;
          case 'liveRoomTools':
            if (params.streamId === stream.id && params.action === 'get') {
              state.roomReads.push(state.seats);
              return reply({ settings: { panel_seat_count: state.seats }, relayActive: false });
            }
            break;
          case 'updateViewerCount':
            if (params.streamId === stream.id && ['join', 'leave'].includes(params.action)) return reply({ success: true });
            break;
          case 'sendGift': {
            const { giftId, creatorId, streamId, quantity } = params;
            state.sendCalls.push({ giftId, creatorId, streamId, quantity });
            if (giftId !== gift.id || creatorId !== creator.id || streamId !== stream.id || quantity !== 1) break;
            state.balance -= gift.cost_denarii;
            const receiptRecorded = mode === 'solo';
            return reply({ success: true, receiptRecorded, transaction: receiptRecorded ? { id: 'fixture-receipt' } : null });
          }
          default:
            return reply({ error: 'No fixture for this function' }, 501);
        }
        state.unexpectedWrites.push(functionName);
        return reply({ error: 'Unexpected fixture request' }, 400);
      }

      if (url.origin === database && url.pathname.startsWith('/rest/v1/')) {
        const table = url.pathname.slice('/rest/v1/'.length);
        const headers = {
          'access-control-allow-origin': origin,
          'access-control-allow-methods': 'GET, OPTIONS',
          'access-control-allow-headers': request.headers()['access-control-request-headers'] || '*',
        };
        if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
        if (method !== 'GET') {
          state.unexpectedWrites.push(`fixture database ${method}`);
          return route.fulfill({ status: 405, headers, json: { message: 'Read-only fixture' } });
        }
        if (mode === 'multi_panel' && table === 'creators' && url.searchParams.get('id') === `eq.${creator.id}`) {
          await page.waitForFunction(() => {
            const video = document.querySelector('video.sr-only');
            return video?.srcObject instanceof MediaStream && video.videoWidth === 160 && video.videoHeight === 90 && !video.paused;
          });
          if (!state.creatorReleasedAfterPlayback) {
            assert.equal(await page.locator('[data-panel-seat="0"] video').count(), 0, 'Host video must not mount before the creator response');
            state.creatorReleasedAfterPlayback = true;
          }
        }
        const tables = {
          streams: [stream],
          creators: [creator],
          gifts: [gift],
          wallets: [{ id: 'fixture-wallet', denarii_balance: state.balance }],
          stream_panel_seats: mode === 'multi_panel' ? [{ ...guest, stream_id: stream.id }] : [],
        };
        return route.fulfill({ headers, json: tables[table] || [] });
      }

      if (url.origin !== origin || method !== 'GET') return route.abort();
      if (url.pathname === '/src/components/stream/ZegoService.jsx') {
        return route.fulfill({ contentType: 'text/javascript', body: zegoFixture });
      }
      const type = request.resourceType();
      if (url.pathname === '/watch-stream' && type === 'document') return route.continue();
      if (['script', 'stylesheet', 'image', 'font', 'manifest', 'media'].includes(type) &&
          !/^\/(?:\.|api(?:\/|$))/.test(url.pathname)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on('pageerror', error => state.pageErrors.push(error.name));
    const settings = page.waitForResponse(response => {
      if (!response.ok() || response.url() !== `${origin}${apiPath}`) return false;
      const { functionName, params } = response.request().postDataJSON();
      return functionName === 'liveRoomTools' && params.action === 'get' && params.streamId === stream.id;
    });
    const [, settingsResponse] = await Promise.all([page.goto(`${origin}/watch-stream?id=${stream.id}`), settings]);
    assert.equal((await settingsResponse.json()).settings.panel_seat_count, 4);
    await run(page, state, stream);
    assert.deepEqual(state.sendCalls, [{ giftId: gift.id, creatorId: creator.id, streamId: stream.id, quantity: 1 }]);
    assert.deepEqual(state.unexpectedWrites, []);
    assert.deepEqual(state.pageErrors, []);
  } finally {
    await context.close();
  }
}

async function assertVideo(page, selector) {
  await page.waitForFunction(css => {
    const video = document.querySelector(css);
    return video?.srcObject instanceof MediaStream && video.videoWidth === 160 && video.videoHeight === 90 && !video.paused;
  }, selector).catch(async cause => {
    const actual = await page.locator('video').evaluateAll(videos => videos.map(video => ({
      seat: video.closest('[data-panel-seat]')?.dataset.panelSeat,
      hasStream: video.srcObject instanceof MediaStream,
      paused: video.paused,
      width: video.videoWidth,
      height: video.videoHeight,
    })));
    throw new Error(`Expected playing fixture video for ${selector}; found ${JSON.stringify(actual)}`, { cause });
  });
  const box = await page.locator(selector).boundingBox();
  assert.ok(box?.height > 50 && box.width > 50, 'Simulated video must occupy a visible stage');
  return box;
}

async function waitForPainted(page, locator) {
  const element = await locator.elementHandle();
  try {
    await page.waitForFunction(node => {
      const box = node.getBoundingClientRect();
      if (box.top < 0 || box.bottom > innerHeight || !box.width || !box.height) return false;
      for (let parent = node; parent; parent = parent.parentElement) {
        if (Number(getComputedStyle(parent).opacity) < 0.99) return false;
      }
      return true;
    }, element);
  } finally {
    await element.dispose();
  }
}

async function assertGiftResult(page, receiptRecorded, capture) {
  const openGifts = page.getByRole('button', { name: 'Send a gift', exact: true });
  const giftButton = page.getByRole('button', { name: new RegExp(gift.name) });
  const send = page.getByRole('button', { name: 'Send', exact: true });
  const success = page.getByText('Gift sent!', { exact: true });
  const warning = page.getByText('The transfer went through, but the gift receipt could not be saved. Do not resend.', { exact: true });
  const celebration = page.getByText(`Demo Creator sent ${gift.name}`, { exact: true });
  await openGifts.click();
  await page.getByText('110', { exact: true }).first().waitFor({ state: 'visible' });
  await giftButton.click();
  const [walletResponse] = await Promise.all([
    page.waitForResponse(response => response.ok() && response.request().method() === 'GET' &&
      response.url().startsWith(`${database}/rest/v1/wallets?`)),
    send.click(),
  ]);
  assert.equal((await walletResponse.json())[0].denarii_balance, 93);
  await giftButton.waitFor({ state: 'hidden' });
  await waitForPainted(page, receiptRecorded ? success : warning);
  if (receiptRecorded) await waitForPainted(page, celebration);
  else assert.equal(await celebration.count(), 0, 'A missing receipt must not trigger a gift celebration');
  assert.equal(await (receiptRecorded ? warning : success).count(), 0);
  await capture(page, receiptRecorded ? 'solo-gift-recorded' : 'panel-gift-receipt-missing');
  await openGifts.click();
  await page.getByText('93', { exact: true }).first().waitFor({ state: 'visible' });
  if (!receiptRecorded) assert.equal(await celebration.count(), 0);
}

async function main() {
  if (process.argv.includes('--help')) return console.log(usage);
  const { chromium } = require('playwright');
  const outputDir = resolve(process.env.VIEWER_SCREENSHOT_DIR || 'docs/audit');
  const screenshots = new Map();
  const capture = async (page, name) => screenshots.set(name, await page.screenshot());
  const browser = await chromium.launch();
  try {
    await inFixture(browser, 'solo', async page => {
      const video = await assertVideo(page, 'video[autoplay]:not([src])');
      assert.ok(video.width >= 380, 'Solo video fills the stage');
      assert.equal(await page.getByRole('region', { name: 'Multi-guest panel' }).count(), 0);
      await capture(page, 'solo-stage');
      await assertGiftResult(page, true, capture);
    });
    console.log('PASS solo: simulated video fills the stage; recorded gift shows confirmation and celebration');

    await inFixture(browser, 'multi_panel', async (page, state) => {
      const panel = page.getByRole('region', { name: 'Multi-guest panel' });
      const seats = panel.getByRole('group', { name: 'Panel seats' }).locator('[data-panel-seat]');
      const hostVideo = '[data-panel-seat="0"] video';
      assert.ok((await assertVideo(page, hostVideo)).width < 300, 'Panel video belongs in the host tile');
      assert.ok(state.creatorReleasedAfterPlayback, 'Creator fixture must be released after hidden playback starts');
      assert.ok(await page.locator(hostVideo).evaluate(video => video.srcObject === document.querySelector('video.sr-only')?.srcObject),
        'Late-mounted host video must attach the same stream as the hidden player');
      assert.equal(await panel.getByRole('group', { name: 'Panel size' }).count(), 0, 'Viewer cannot set panel size');
      const documentHandle = await page.evaluateHandle(() => document);
      const layouts = [4, 6, 9, 12, 4];
      for (const [index, count] of layouts.entries()) {
        state.seats = count;
        await page.waitForFunction(expected => document.querySelectorAll('[data-panel-seat]').length === expected, count);
        assert.deepEqual(await seats.evaluateAll(nodes => nodes.map(node => Number(node.dataset.panelSeat))), Array.from({ length: count }, (_, index) => index));
        await seats.nth(2).getByText(guest.occupant_name, { exact: true }).waitFor({ state: 'visible' });
        await seats.last().waitFor({ state: 'visible' });
        await assertVideo(page, hostVideo);
        await capture(page, `panel-${count}-seats${index === layouts.length - 1 ? '-restored' : ''}`);
      }
      assert.ok(await documentHandle.evaluate(previous => previous === document), 'Seat changes do not reload the viewer');
      assert.deepEqual(state.roomReads.filter((count, index, reads) => count !== reads[index - 1]), layouts);
      await assertGiftResult(page, false, capture);
    });
    console.log('PASS panel: late creator attaches the already-playing stream; 4 → 6 → 9 → 12 → 4 without reload; missing receipt warns without celebrating');
  } finally {
    await browser.close();
  }
  await mkdir(outputDir, { recursive: true });
  for (const [name, screenshot] of screenshots) {
    const path = join(outputDir, `viewer-fixture-${name}.png`);
    await writeFile(path, screenshot);
    console.log(`Screenshot: ${path}`);
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
