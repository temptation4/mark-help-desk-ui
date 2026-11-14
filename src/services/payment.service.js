import { authHeaders, handleUnauthorized } from "../lib/auth";
import { DEMO } from "../lib/demo";

/**
 * The payments API, served by the razorpay-payment-service (a separate microservice with its own database). The browser only ever sends an amount
 * and, after Razorpay's popup, what the popup returned; the order, the receipt and the "is it really paid?" check are all the service's job.
 * Calls go to /api/payments/..., which the dev proxy (vite.config.js) and the hosted site both forward to that service.
 *
 * Every function resolves with the JSON the service sent, or throws an Error whose message can be shown to the user.
 */

const UNAVAILABLE = "Payments are not available right now. The payment service is not reachable.";

async function call(path, options = {}) {
  let response;
  try {
    response = await fetch(path, { ...options, headers: { "Content-Type": "application/json", ...authHeaders(), ...options.headers } });
  } catch {
    throw new Error(UNAVAILABLE);
  }
  if (response.status === 401) {
    handleUnauthorized();
    throw new Error("Please log in again.");
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    // No message from the service itself means the request never reached it (the proxy or a gateway answered instead).
    if (body.error) throw new Error(body.error);
    throw new Error([404, 500, 502, 503, 504].includes(response.status) ? UNAVAILABLE : `Something went wrong (status ${response.status}).`);
  }
  return body;
}

// ---- the demo (GitHub Pages, no backend): the same shapes, made up, so the page can be tried without a payment service ----
const demoPayments = [];
const demoConfig = { currency: "INR", minAmount: 1, maxAmount: 50000, presets: [49, 99, 199, 499], testMode: true, demo: true };
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** {currency, minAmount, maxAmount, presets, testMode}: what the page needs before it draws itself. */
export async function getPaymentConfig() {
  if (DEMO) return demoConfig;
  return call("/api/payments/config");
}

/** Creates an order for `amount` rupees. Resolves with {razorpayOrderId, keyId, amount (in paise), currency}: what Razorpay's checkout popup needs. */
export async function createPaymentOrder(amount) {
  if (DEMO) {
    await pause(400);
    const order = { razorpayOrderId: `order_demo_${Date.now()}`, keyId: "rzp_test_demo", amount: Math.round(Number(amount) * 100), currency: "INR" };
    demoPayments.unshift({ razorpayOrderId: order.razorpayOrderId, razorpayPaymentId: null, amount: order.amount, currency: "INR", status: "CREATED", createdOn: new Date().toISOString(), paidOn: null });
    return order;
  }
  return call("/api/payments/orders", { method: "POST", body: JSON.stringify({ amount }) });
}

/**
 * Tells the service what the popup returned (Razorpay's razorpay_order_id, razorpay_payment_id and razorpay_signature). The service checks the signature and asks
 * Razorpay whether the money really arrived. Resolves with {status: "PAID" | "PENDING" | "FAILED", message, ...}.
 */
export async function verifyPayment(popupResult) {
  if (DEMO) {
    await pause(600);
    const entry = demoPayments.find((p) => p.razorpayOrderId === popupResult.razorpay_order_id);
    if (entry) Object.assign(entry, { status: "PAID", razorpayPaymentId: popupResult.razorpay_payment_id, paidOn: new Date().toISOString() });
    return { status: "PAID", message: "Payment received. Thank you! (demo: no real money moved)", razorpayOrderId: popupResult.razorpay_order_id, razorpayPaymentId: popupResult.razorpay_payment_id, amount: entry?.amount ?? 0, currency: "INR" };
  }
  return call("/api/payments/verify", {
    method: "POST",
    body: JSON.stringify({
      razorpayOrderId: popupResult.razorpay_order_id,
      razorpayPaymentId: popupResult.razorpay_payment_id,
      razorpaySignature: popupResult.razorpay_signature,
    }),
  });
}

/** The signed-in user's payments, newest first: [{razorpayOrderId, razorpayPaymentId, amount (paise), currency, status, createdOn, paidOn}]. */
export async function listMyPayments() {
  if (DEMO) return [...demoPayments];
  return call("/api/payments");
}
