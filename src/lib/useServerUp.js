import { useSyncExternalStore } from "react";
import { DEMO } from "./demo";

// Is the server behind `path` running? Mark only shows up while it is: a robot that cheerfully offers help when nothing can
// answer would be a lie. A network error or a 502/503/504 (what the dev proxy or a gateway sends when the server is down)
// means "down". The backend answers GET /api/v1/helpdesk/health with 200 and no login needed, so only a 200 counts as "up".
//
// One check is shared by every component that asks (and by React's double mount in development), and it does NOT poll while the
// server is up, so the browser's network tab stays quiet. It looks again only when:
//  - the page loads;
//  - the tab comes back into view or the browser goes back online;
//  - a request to the backend fails (see reportBackendUnreachable);
//  - the server is down: then again after 4 s, 8 s, 16 s ... up to a minute (only while the tab is visible), so a server that
//    stays off does not fill the network tab with red lines. Coming back to the tab, going online or a failed request check at once.

const UNREACHABLE = "backend-unreachable";
const RETRY_WHEN_DOWN_MS = 4000;
const MAX_RETRY_MS = 60000;

/** Call this when a request to the backend failed: the check then runs right away. */
export function reportBackendUnreachable() {
  window.dispatchEvent(new Event(UNREACHABLE));
}

const stores = new Map(); // one per health URL

function createStore(path) {
  let up = DEMO; // not shown until the first check says yes (the hosted demo has no backend and is always "up")
  let inFlight = null;
  let timer;
  let delay = RETRY_WHEN_DOWN_MS; // grows while the server stays down
  let watchers = 0;
  const listeners = new Set();

  const setUp = (value) => {
    if (up === value) return;
    up = value;
    listeners.forEach((listener) => listener());
  };

  // only one request at a time, however many callers ask
  const check = () => inFlight ?? (inFlight = (async () => {
    clearTimeout(timer);
    let reachable = false;
    try {
      reachable = (await fetch(path, { cache: "no-store" })).ok;
    } catch {
      reachable = false;
    }
    setUp(reachable);
    if (reachable) delay = RETRY_WHEN_DOWN_MS;
    else if (watchers > 0) {
      timer = setTimeout(retryWhileVisible, delay);
      delay = Math.min(delay * 2, MAX_RETRY_MS);
    }
  })().finally(() => { inFlight = null; }));

  const retryWhileVisible = () => (document.visibilityState === "visible" ? check() : (timer = setTimeout(retryWhileVisible, delay)));
  const checkNow = () => { delay = RETRY_WHEN_DOWN_MS; return check(); };
  const checkWhenVisible = () => document.visibilityState === "visible" && checkNow();

  const start = () => {
    document.addEventListener("visibilitychange", checkWhenVisible);
    window.addEventListener("online", checkNow);
    window.addEventListener(UNREACHABLE, checkNow);
    check();
  };
  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", checkWhenVisible);
    window.removeEventListener("online", checkNow);
    window.removeEventListener(UNREACHABLE, checkNow);
  };

  return {
    // look right now and say what was found (used before a message is sent, so a down server costs one quick check, not a failed send)
    recheck: () => check().then(() => up),
    getSnapshot: () => up,
    subscribe(listener) {
      listeners.add(listener);
      if (!DEMO && ++watchers === 1) start();
      return () => {
        listeners.delete(listener);
        if (!DEMO && --watchers === 0) stop();
      };
    },
  };
}

function storeFor(path) {
  if (!stores.has(path)) stores.set(path, createStore(path));
  return stores.get(path);
}

/** Checks the server now (sharing any check already running). Resolves with true when it answered. */
export function checkServer(path) {
  return DEMO ? Promise.resolve(true) : storeFor(path).recheck();
}

export function useServerUp(path) {
  const store = storeFor(path);
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
