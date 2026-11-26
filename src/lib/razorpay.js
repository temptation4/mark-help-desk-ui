// Razorpay's own checkout popup (checkout.js). Razorpay draws it and takes the card or UPI details: our page never sees them.
// The popup only needs the order the payment service made and Razorpay's PUBLIC key id. The secret stays in the payment service.

const CHECKOUT_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

function loadCheckoutScript() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const existing = document.querySelector("script[data-razorpay]");
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", resolve, { once: true });
    script.addEventListener("error", () => reject(new Error("Could not load Razorpay's checkout. Check your internet connection and try again.")), { once: true });
    if (!existing) {
      script.src = CHECKOUT_SCRIPT;
      script.async = true;
      script.dataset.razorpay = "1";
      document.head.appendChild(script);
    }
  });
}

/** Loads Razorpay's script in the background, so the popup opens at once when the user clicks Pay. */
export function preloadCheckout() {
  loadCheckoutScript().catch(() => {}); // a failure here is reported when the user actually pays
}

/**
 * Opens the popup for `order` ({razorpayOrderId, keyId, amount in paise, currency}).
 *   onSuccess(result)  the user paid: result is {razorpay_order_id, razorpay_payment_id, razorpay_signature}. Send it to the service to confirm.
 *   onDismiss()        the user closed the popup without paying
 *   onFailed(message)  the payment was refused (the popup stays open so the user can try another way)
 */
export async function openCheckout({ order, email, name, description, onSuccess, onDismiss, onFailed }) {
  await loadCheckoutScript();
  const checkout = new window.Razorpay({
    key: order.keyId,
    amount: order.amount,
    currency: order.currency,
    order_id: order.razorpayOrderId,
    name,
    description,
    prefill: { email },
    theme: { color: "#171717" },
    handler: onSuccess,
    modal: { ondismiss: onDismiss },
  });
  checkout.on("payment.failed", (response) => onFailed?.(response?.error?.description ?? "The payment failed. You have not been charged."));
  checkout.open();
}
