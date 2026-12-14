#!/usr/bin/env node
/**
 * Takes the app screenshots used on the landing page, from the mobile shell's web build in mock
 * mode, with seeded learning state (a streak, courses in progress, bookmarks):
 *
 *   npm --prefix ../mobile-shell run web -- --port 8082     # in another terminal
 *   npm run capture                                          # writes site/assets/screens/*.webp
 *
 * SHELL_URL (default http://localhost:8082) and CHROME (default google-chrome) override the
 * defaults. Drives headless Chrome over the DevTools protocol with Node's own WebSocket: no
 * dependencies. Re-run it after a UI change in the shell and commit the images.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { root } from './site.mjs';

const SHELL = (process.env.SHELL_URL ?? 'http://localhost:8082').replace(/\/$/, '');
const CHROME = process.env.CHROME ?? 'google-chrome';
const PORT = 9333;
const OUT = path.join(root, 'assets', 'screens');
// An iPhone 14-sized phone at 2x: 780 × 1688 images.
const DEVICE = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };

/** The screens on the landing page. `settle` waits for the miniapp or images to load. */
const SHOTS = [
  { name: 'home', route: '/', settle: 5000 },
  { name: 'course', route: '/courses/tieng-anh-1', settle: 9000 },
  { name: 'shop', route: '/shop', settle: 5000 },
  { name: 'profile', route: '/profile', settle: 4000 },
];

function dayKey(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** What a learner a couple of weeks in has: grade 6, a 12-day streak, two courses under way. */
function learningState() {
  const now = new Date();
  const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const course = (completed, total, label, days, extra = {}) => ({
    progress: { completed, total, label },
    status: completed >= total ? 'completed' : 'in_progress',
    openedAt: ago(days + 10),
    updatedAt: ago(days),
    clientUpdatedAt: ago(days),
    ...extra,
  });
  return {
    gradeId: 'grade-6',
    lastCourseId: 'toan-6',
    courses: {
      'toan-6': course(7, 12, 'Phân số', 0),
      'tieng-anh-1': course(12, 12, 'Colours', 3, { completedAt: ago(3) }),
      'sach-noi-de-men': course(4, 10, 'Chương 4', 1),
    },
    bookmarks: ['toan-6', 'sach-noi-de-men', 'sach-noi-english-stories'],
    activityDays: Array.from({ length: 12 }, (_, i) => dayKey(new Date(now.getTime() - i * 86_400_000))),
  };
}

class Page {
  #ws;
  #id = 0;
  #pending = new Map();

  static async open(wsUrl) {
    const page = new Page();
    page.#ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      page.#ws.onopen = resolve;
      page.#ws.onerror = reject;
    });
    page.#ws.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      const pending = page.#pending.get(message.id);
      if (!pending) return;
      page.#pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    };
    return page;
  }

  send(method, params = {}) {
    const id = ++this.#id;
    this.#ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.#pending.set(id, { resolve, reject }));
  }

  async goto(url) {
    await this.send('Page.navigate', { url });
    // The shell is a single-page app: wait for the document, then let it render.
    for (let i = 0; i < 50; i += 1) {
      const { result } = await this.send('Runtime.evaluate', { expression: 'document.readyState' });
      if (result.value === 'complete') return;
      await sleep(200);
    }
  }

  close() {
    this.#ws.close();
  }
}

async function devtools(dataDir) {
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${dataDir}`,
      '--no-first-run',
      '--hide-scrollbars',
      '--force-color-profile=srgb',
      '--lang=vi-VN',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  for (let i = 0; i < 50; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = targets.find((t) => t.type === 'page');
      if (page) return { chrome, wsUrl: page.webSocketDebuggerUrl };
    } catch {
      // not listening yet
    }
    await sleep(200);
  }
  chrome.kill();
  throw new Error(`Chrome did not start (${CHROME}); set CHROME to its path`);
}

async function main() {
  try {
    await fetch(SHELL);
  } catch {
    console.error(`capture: nothing at ${SHELL}. Start the shell first:\n  npm --prefix ../mobile-shell run web -- --port 8082`);
    process.exit(1);
  }
  mkdirSync(OUT, { recursive: true });
  const dataDir = mkdtempSync(path.join(tmpdir(), 'duckne-capture-'));
  const { chrome, wsUrl } = await devtools(dataDir);
  const page = await Page.open(wsUrl);
  try {
    await page.send('Page.enable');
    await page.send('Emulation.setDeviceMetricsOverride', DEVICE);
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    // Seed the state the shell keeps in AsyncStorage (localStorage on web), then load each screen.
    await page.goto(`${SHELL}/`);
    await sleep(1500);
    const seed = {
      'learning.state.v2': JSON.stringify(learningState()),
      // Open the English course in English without the "no Vietnamese version" notice.
      'shell.courseLocale.v1': JSON.stringify({ 'tieng-anh-1': 'en' }),
    };
    await page.send('Runtime.evaluate', {
      expression: `localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(seed)})) localStorage.setItem(k, v); true`,
    });
    for (const shot of SHOTS) {
      await page.goto(`${SHELL}${shot.route}`);
      await sleep(shot.settle);
      const { data } = await page.send('Page.captureScreenshot', { format: 'webp', quality: 86 });
      const file = path.join(OUT, `${shot.name}.webp`);
      writeFileSync(file, Buffer.from(data, 'base64'));
      console.log(`capture: ${path.relative(process.cwd(), file)}`);
    }
  } finally {
    page.close();
    chrome.kill();
    await sleep(300);
    rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`capture: ${error.message}`);
  process.exit(1);
});
