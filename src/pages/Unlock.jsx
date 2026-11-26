import React, { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "../components/ui/button";
import MoodAvatar from "../components/MoodAvatar";
import { currentEmail } from "../lib/auth";
import { DEMO } from "../lib/demo";
import { getAccess, grantDemoPass, onAccessChange, refreshAccess } from "../lib/access";
import { openCheckout, preloadCheckout } from "../lib/razorpay";
import { createPassOrder, verifyPayment } from "../services/payment.service";

// Bits of confetti for the success screen: where they start, how far they drift, how late they fall, and their colour.
const CONFETTI = Array.from({ length: 22 }, (_, i) => ({
  left: 6 + ((i * 4.3) % 88),
  dx: ((i % 7) - 3) * 26,
  delay: (i % 6) * 0.09,
  hue: (i * 47) % 360,
}));

/** A spinning rupee coin with soft rings pulsing out of it. */
function Coin() {
  return (
    <div className="relative flex h-20 w-20 items-center justify-center" aria-hidden="true">
      <span className="absolute inset-0 animate-ping rounded-full bg-amber-300/50" />
      <span className="absolute inset-2 animate-ping rounded-full bg-amber-300/40 [animation-delay:0.5s]" />
      <div className="anim-coin relative flex h-16 w-16 items-center justify-center rounded-full border-4 border-amber-500 bg-gradient-to-br from-amber-200 to-amber-400 text-2xl font-bold text-amber-800 shadow-lg">
        ₹
      </div>
    </div>
  );
}

/** A green circle and tick that draw themselves, with confetti falling behind. */
function Success() {
  return (
    <div className="relative flex h-28 w-28 items-center justify-center" aria-hidden="true">
      <svg viewBox="0 0 52 52" className="anim-pop h-24 w-24 text-emerald-500">
        <circle cx="26" cy="26" r="24" fill="none" stroke="currentColor" strokeWidth="3" />
        <path
          d="M14 27l8 8 16-17"
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="anim-check"
          style={{ strokeDasharray: 40, strokeDashoffset: 40 }}
        />
      </svg>
      <div className="pointer-events-none absolute -top-10 left-1/2 h-0 w-72 -translate-x-1/2">
        {CONFETTI.map((piece, i) => (
          <span
            key={i}
            className="anim-confetti absolute h-2.5 w-1.5 rounded-sm"
            style={{ left: `${piece.left}%`, "--dx": `${piece.dx}px`, animationDelay: `${piece.delay}s`, backgroundColor: `hsl(${piece.hue} 85% 55%)` }}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Shown when the free chat time is over. The user pays on Razorpay's own checkout popup, and the pass is given only after the payment
 * service has confirmed the payment with Razorpay itself (the server decides, never this page):
 *
 *   Pay -> POST /pass-order (price fixed on the server) -> Razorpay popup -> POST /verify (signature + Razorpay says "captured") -> pass -> chat
 *
 * If the popup says "paid" but the confirmation cannot be reached, the popup's answer is kept and "Check my payment" asks again, so money
 * taken is never lost. Razorpay also tells the payment service by webhook, so a user who closes the page after paying still gets the pass.
 */
function Unlock() {
  const navigate = useNavigate();
  const location = useLocation();
  const backTo = location.state?.from || "/chat/new";

  const [phase, setPhase] = useState("idle"); // idle | working (order, popup or confirmation in progress) | success
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(""); // a message while the bank has not finished the payment
  const [unconfirmed, setUnconfirmed] = useState(null); // the popup's answer, when the service could not confirm it yet
  const { trialMinutes, passMinutes, priceRupees } = getAccess();
  const [, rerender] = useState(0);
  const stillHere = useRef(true);

  useEffect(() => {
    stillHere.current = true;
    preloadCheckout();
    const stop = onAccessChange(() => rerender((n) => n + 1)); // the prices and minutes come from the server
    // Someone who already has time left (or just paid in another tab) goes straight back to Mark.
    refreshAccess().then((access) => {
      if (stillHere.current && access.state !== "locked" && access.state !== "unknown") navigate(backTo, { replace: true });
    });
    return () => {
      stillHere.current = false;
      stop();
    };
  }, [backTo, navigate]);

  // After the celebration, back to the chat.
  useEffect(() => {
    if (phase !== "success") return;
    const timer = setTimeout(() => navigate(backTo, { replace: true }), 2600);
    return () => clearTimeout(timer);
  }, [phase, backTo, navigate]);

  /** Asks the payment service to confirm what the popup returned. */
  async function confirm(popupResult) {
    setPhase("working");
    setError("");
    try {
      const result = await verifyPayment(popupResult);
      if (result.status === "PAID") {
        setUnconfirmed(null);
        if (DEMO) grantDemoPass();
        else await refreshAccess();
        setPhase("success");
      } else if (result.status === "PENDING") {
        // The bank has not finished. Razorpay will tell the service in a moment; check for the pass a few times.
        setUnconfirmed(popupResult);
        setWaiting(result.message);
        setPhase("idle");
        pollForPass();
      } else {
        setUnconfirmed(null);
        setError(result.message || "The payment failed. You have not been charged.");
        setPhase("idle");
      }
    } catch (e) {
      setUnconfirmed(popupResult); // keep it: the money may have been taken
      setError(`${e.message} Your payment is safe. Tap "Check my payment" to try again.`);
      setPhase("idle");
    }
  }

  async function pollForPass() {
    for (let i = 0; i < 15 && stillHere.current; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      const access = await refreshAccess();
      if (access.state === "paid") {
        setWaiting("");
        setUnconfirmed(null);
        setPhase("success");
        return;
      }
    }
  }

  async function handlePay() {
    setError("");
    setWaiting("");
    setPhase("working");
    try {
      const order = await createPassOrder();
      if (DEMO) { // no Razorpay on the hosted demo: pretend the popup paid
        await confirm({ razorpay_order_id: order.razorpayOrderId, razorpay_payment_id: `pay_demo_${Date.now()}`, razorpay_signature: "demo" });
        return;
      }
      await openCheckout({
        order,
        email: currentEmail(),
        name: "Mark helpdesk",
        description: `${passMinutes}-minute pass`,
        onSuccess: (popupResult) => confirm(popupResult),
        onDismiss: () => setPhase((current) => (current === "working" ? "idle" : current)), // closed without paying
        onFailed: (message) => setError(message),
      });
    } catch (e) {
      setError(e.message);
      setPhase("idle");
    }
  }

  const working = phase === "working";

  return (
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center gap-5 overflow-hidden bg-gradient-to-b from-muted/40 to-background px-4 py-10 text-center">
      <Button variant="outline" size="sm" className="absolute left-4 top-4 gap-1.5" onClick={() => navigate("/")}>
        <ArrowLeft className="h-3.5 w-3.5" />
        Home
      </Button>

      {phase === "success" ? (
        <>
          <Success />
          <div className="anim-pop">
            <h1 className="text-3xl font-bold">You're all set!</h1>
            <p className="mt-2 text-muted-foreground">Mark is yours for the next {passMinutes} minutes. Taking you back to the chat...</p>
          </div>
        </>
      ) : (
        <>
          <div className="anim-float">
            <MoodAvatar mood="sad" size={150} />
          </div>

          <div>
            <h1 className="text-3xl font-bold">Your free {trialMinutes} {trialMinutes === 1 ? "minute" : "minutes"} with Mark {trialMinutes === 1 ? "is" : "are"} up</h1>
            <p className="mx-auto mt-2 max-w-md text-muted-foreground">
              Keep chatting for {passMinutes} minutes more for just <span className="font-semibold text-foreground">₹{priceRupees}</span>.
            </p>
          </div>

          <Coin />

          <div className="flex w-full max-w-sm flex-col gap-3">
            {unconfirmed ? (
              <Button size="lg" onClick={() => confirm(unconfirmed)} disabled={working} className="cursor-pointer">
                {working ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check my payment"}
              </Button>
            ) : (
              <Button size="lg" onClick={handlePay} disabled={working} className="anim-glow relative cursor-pointer overflow-hidden">
                <span className="anim-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-white/25" aria-hidden="true" />
                <span className="relative flex items-center justify-center gap-2">
                  {working ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Working...
                    </>
                  ) : (
                    `Pay ₹${priceRupees} to unlock Mark`
                  )}
                </span>
              </Button>
            )}

            {waiting && <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{waiting}</p>}
            {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

            <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5" />
              Paid securely on Razorpay. Your card or UPI details never touch this app.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

export default Unlock;
