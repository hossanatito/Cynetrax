// Local copies of the PRD test sites. Run `node tests/fixtures/server.mjs [port]`, or import startServer.
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { CSS, html, layout } from './sites/util.mjs';
import * as quotes from './sites/quotes.mjs';
import * as countries from './sites/countries.mjs';
import * as hockey from './sites/hockey.mjs';
import * as oscars from './sites/oscars.mjs';
import * as books from './sites/books.mjs';
import * as ws from './sites/ws.mjs';
import * as emails from './sites/emails.mjs';
import * as blog from './sites/blog.mjs';
import * as inplace from './sites/inplace.mjs';
import * as edge from './sites/edge.mjs';

const SITES = [quotes, countries, hockey, oscars, books, ws, emails, blog, inplace, edge];
const INDEX = ['quotes/', 'quotes/js/', 'countries/', 'hockey/', 'oscars/', 'books/', 'ws/pagination', 'ws/load-more', 'ws/load-more-stuck', 'ws/scroll', 'ws/scroll-virtual', 'emails/', 'blog', 'inplace/', 'edge/'];
const MAX_DELAY = 60_000;

/** Answers one request; pure apart from the clock, so it can be tested without a socket. */
export function respond({ url, method = 'GET', host = '127.0.0.1', cookie = '' }) {
  const u = new URL(url, `http://${host}`);
  if (u.pathname === '/') return html(layout({ title: 'Cynetrax test sites', body: `<div class="container"><h1>Test sites</h1><ul>${INDEX.map((p) => `<li><a href="/${p}">/${p}</a></li>`).join('')}</ul></div>` }));
  if (u.pathname === '/static/site.css') return { type: 'text/css; charset=utf-8', body: CSS };
  if (u.pathname === '/favicon.ico') return { status: 204, type: 'image/x-icon', body: '' };
  const cookies = Object.fromEntries(cookie.split(/;\s*/).filter(Boolean).map((c) => [c.slice(0, c.indexOf('=')), c.slice(c.indexOf('=') + 1)]));
  const ctx = { path: decodeURI(u.pathname), q: u.searchParams, origin: u.origin, method, cookies };
  for (const site of SITES) {
    const res = site.handle(ctx);
    if (!res) continue;
    // Only XHR answers carry a delay; ?delay=ms replaces it.
    const delay = 'delay' in res && u.searchParams.has('delay') ? Number(u.searchParams.get('delay')) || 0 : res.delay ?? 0;
    return { ...res, delay: Math.min(MAX_DELAY, Math.max(0, delay)) };
  }
  return html(layout({ title: '404 Not Found', body: '<h1>Not Found</h1>' }), { status: 404 });
}

function listener(req, res) {
  let out;
  try {
    out = respond({ url: req.url, method: req.method, host: req.headers.host, cookie: req.headers.cookie });
  } catch (error) {
    out = { status: 500, type: 'text/plain; charset=utf-8', body: String(error?.stack ?? error) };
  }
  req.resume();
  const send = () => {
    if (res.destroyed) return;
    res.writeHead(out.status ?? 200, { 'Content-Type': out.type, 'Cache-Control': 'no-store', ...out.headers });
    res.end(req.method === 'HEAD' ? undefined : out.body);
  };
  if (out.delay) setTimeout(send, out.delay);
  else send();
}

const listen = (port, host) => new Promise((resolve, reject) => {
  const server = http.createServer(listener);
  server.once('error', reject);
  server.listen(port, host, () => resolve(server));
});

/** Starts on this machine only. Also answers on ::1 when it can, because `localhost` may mean either. */
export async function startServer(port = 0) {
  const main = await listen(port, '127.0.0.1');
  const actual = main.address().port;
  const servers = [main];
  try {
    servers.push(await listen(actual, '::1'));
  } catch {
    // No IPv6 here; browsers fall back to 127.0.0.1.
  }
  return {
    url: `http://127.0.0.1:${actual}`,
    port: actual,
    async close() {
      await Promise.all(servers.map((s) => new Promise((done) => {
        s.close(done);
        s.closeAllConnections();
      })));
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startServer(Number(process.argv[2] ?? 4310));
  console.log(`Test sites: ${url}/`);
}
