import { currentEmail } from "./auth";
import { DEMO } from "./demo";
import { getAccessStatus } from "../services/payment.service";

// Who may chat with Mark right now: everybody gets a free trial, counted from their first message; after that they need a paid pass.
//
// The decision is made on the SERVER (the payment service keeps the trial and the passes, and the help-desk service refuses
// the chat when the user is not allowed). This file only shows it: it keeps the last answer from the server and counts down from it,
// so the header timer ticks without asking every second. In the hosted demo (no backend) the same rules run in localStorage.

const DEMO_TRIAL_MINUTES = 1;
const DEMO_PASS_MINUTES = 60;

let snapshot = null; // the server's last answer: {email, state, msLeft, started, trialMinutes, passMinutes, priceRupees, at}
const listeners = new Set();

function notify() {
  listeners.forEach((fn) => fn());
}

/** Calls `fn` whenever the access answer changes (a refresh, a payment, a refused message). Returns a function that stops it. */
export function onAccessChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ---------- demo: the same rules in localStorage ----------
const trialKey = () => `helpdesk.trial.${currentEmail()}`;
const passKey = () => `helpdesk.pass.${currentEmail()}`;

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage is blocked: the demo clock simply does not persist
  }
}

function demoAccess(now) {
  const trialMs = DEMO_TRIAL_MINUTES * 60000;
  const base = { trialMinutes: DEMO_TRIAL_MINUTES, passMinutes: DEMO_PASS_MINUTES, priceRupees: 10 };
  const pass = read(passKey());
  if (pass?.until > now) return { ...base, state: "paid", msLeft: pass.until - now };
  const trial = read(trialKey());
  if (!trial) return { ...base, state: "trial", msLeft: trialMs };
  const msLeft = trial.startedAt + trialMs - now;
  return msLeft > 0 ? { ...base, state: "trial", msLeft } : { ...base, state: "locked", msLeft: 0 };
}

// ---------- the real thing ----------

/** {state: "unknown" | "trial" | "paid" | "locked", msLeft, trialMinutes, passMinutes, priceRupees}. "unknown" until the server has answered once. */
export function getAccess(now = Date.now()) {
  if (DEMO) return demoAccess(now);
  const defaults = { trialMinutes: 10, passMinutes: 60, priceRupees: 10 };
  if (!snapshot || snapshot.email !== currentEmail()) return { ...defaults, state: "unknown", msLeft: 0 };

  const { state, started, at, email, msLeft: serverLeft, ...numbers } = snapshot;
  if (state === "locked") return { ...numbers, state, msLeft: 0 };
  const msLeft = started ? serverLeft - (now - at) : serverLeft; // a trial that has not started does not count down
  if (msLeft <= 0) return { ...numbers, state: "locked", msLeft: 0 };
  return { ...numbers, state, msLeft };
}

/** Asks the server where the user stands and remembers the answer. Resolves with getAccess(). A failed call keeps the last answer. */
export async function refreshAccess() {
  if (DEMO) return getAccess();
  try {
    const view = await getAccessStatus();
    snapshot = { ...view, email: currentEmail(), at: Date.now() };
    notify();
  } catch {
    // the payment service is down: keep showing the last answer; the help desk decides for real on every message
  }
  return getAccess();
}

/** The help desk refused a message because the free time is over: lock at once, without waiting for the next refresh. */
export function markLocked() {
  snapshot = { ...(snapshot ?? { trialMinutes: 10, passMinutes: 60, priceRupees: 10 }), email: currentEmail(), state: "locked", msLeft: 0, started: true, at: Date.now() };
  notify();
}

/** Demo only: starts the free-time clock at the user's first message. (The real server starts it by itself.) */
export function startTrial() {
  if (DEMO && !read(trialKey())) write(trialKey(), { startedAt: Date.now() });
}

/** Demo only: unlocks Mark for a pass from now. (The real pass is granted by the payment service once Razorpay confirms the payment.) */
export function grantDemoPass() {
  write(passKey(), { until: Date.now() + DEMO_PASS_MINUTES * 60000 });
  if (!read(trialKey())) write(trialKey(), { startedAt: Date.now() - DEMO_TRIAL_MINUTES * 60000 });
  notify();
}

/** 605000 -> "10:05"; an hour or more -> "1:00:00". */
export function formatLeft(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
}
