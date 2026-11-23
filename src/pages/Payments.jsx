import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Check, Clock, ExternalLink, IndianRupee, ShieldCheck, X } from "lucide-react";
import { Button, buttonVariants } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import RoamingRobot from "../components/RoamingRobot";
import { currentEmail } from "../lib/auth";
import { DEMO } from "../lib/demo";
import { openCheckout } from "../lib/razorpay";
import { useServerUp } from "../lib/useServerUp";
import { createPaymentOrder, getPaymentConfig, listMyPayments, verifyPayment } from "../services/payment.service";

/** The account's public Razorpay payment link (a public address, not a secret). */
const PAYMENT_LINK = "https://razorpay.me/@neelu";

/** An amount in paise as rupees: 9950 -> "₹99.50". */
const rupees = (paise, currency = "INR") => new Intl.NumberFormat("en-IN", { style: "currency", currency }).format((paise ?? 0) / 100);

const STATUS_LOOK = {
  PAID: { label: "Paid", icon: Check, className: "bg-emerald-100 text-emerald-800" },
  PENDING: { label: "Pending", icon: Clock, className: "bg-amber-100 text-amber-800" },
  CREATED: { label: "Not paid", icon: Clock, className: "bg-slate-100 text-slate-700" },
  FAILED: { label: "Failed", icon: X, className: "bg-red-100 text-red-800" },
};

function StatusBadge({ status }) {
  const look = STATUS_LOOK[status] ?? STATUS_LOOK.CREATED;
  const Icon = look.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${look.className}`}>
      <Icon className="h-3 w-3" />
      {look.label}
    </span>
  );
}

/**
 * Pay with Razorpay. The page only asks for an amount. The payment service (a separate microservice) makes the order, Razorpay's popup takes the
 * payment, and the service then confirms it with Razorpay itself before it says "Paid": nothing here decides that a payment worked.
 *
 *   amount -> POST /api/payments/orders -> Razorpay popup -> POST /api/payments/verify -> PAID / PENDING / FAILED
 */
function Payments() {
  const navigate = useNavigate();
  const serverUp = useServerUp("/api/v1/helpdesk/health"); // Mark only turns up while the backend is running

  const [config, setConfig] = useState(null); // null while loading, {unavailable: message} when the service cannot be reached
  const [amount, setAmount] = useState("99");
  const [busy, setBusy] = useState(""); // "", "creating", "paying" (the popup is open) or "confirming"
  const busyRef = useRef("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [payments, setPayments] = useState([]);
  const [reaction, setReaction] = useState(null); // Mark cheers when a payment goes through

  const setBusyNow = (value) => {
    busyRef.current = value;
    setBusy(value);
  };

  const refreshPayments = useCallback(() => {
    listMyPayments().then(setPayments).catch(() => {}); // the list is a nicety: the page works without it
  }, []);

  useEffect(() => {
    getPaymentConfig()
      .then((loaded) => {
        setConfig(loaded);
        refreshPayments();
      })
      .catch((e) => setConfig({ unavailable: e.message }));
  }, [refreshPayments]);

  /** The amount typed, as a number, or an error message when it is not one the service would accept. */
  function checkAmount() {
    const value = Number(amount);
    if (!amount.trim() || !Number.isFinite(value)) return { problem: "Enter an amount." };
    const paise = value * 100;
    if (Math.abs(paise - Math.round(paise)) > 1e-6) return { problem: "Use at most two decimals, for example 99.50." };
    if (value < config.minAmount) return { problem: `The smallest amount is ${config.minAmount} rupees.` };
    if (value > config.maxAmount) return { problem: `The largest amount is ${config.maxAmount} rupees.` };
    return { value };
  }

  function finished(outcome) {
    setResult(outcome);
    setReaction({ id: crypto.randomUUID(), name: outcome.status === "PAID" ? "congrats" : outcome.status === "FAILED" ? "sad" : "thinking" });
    refreshPayments();
  }

  async function confirm(popupResult) {
    setBusyNow("confirming");
    try {
      finished(await verifyPayment(popupResult));
    } catch (e) {
      setError(e.message);
      setReaction({ id: crypto.randomUUID(), name: "sad" });
    } finally {
      setBusyNow("");
      refreshPayments();
    }
  }

  async function handlePay() {
    setError("");
    setResult(null);
    const checked = checkAmount();
    if (checked.problem) return setError(checked.problem);

    try {
      setBusyNow("creating");
      const order = await createPaymentOrder(checked.value);
      setBusyNow("paying");

      if (DEMO) { // no Razorpay on the hosted demo: pretend the popup paid
        await confirm({ razorpay_order_id: order.razorpayOrderId, razorpay_payment_id: `pay_demo_${Date.now()}`, razorpay_signature: "demo" });
        return;
      }

      await openCheckout({
        order,
        email: currentEmail(),
        name: "Mark Help Desk",
        description: `Payment of ${rupees(order.amount, order.currency)}`,
        onSuccess: confirm,
        onDismiss: () => { if (busyRef.current === "paying") setBusyNow(""); }, // closed without paying
        onFailed: (message) => setError(message),
      });
    } catch (e) {
      setError(e.message);
      setBusyNow("");
    }
  }

  const working = busy !== "";
  const payLabel = Number(amount) > 0 ? `Pay ${rupees(Math.round(Number(amount) * 100))} with Razorpay` : "Pay with Razorpay";
  const buttonText = { creating: "Creating your order...", paying: "Waiting for the payment window...", confirming: "Confirming your payment..." }[busy] ?? payLabel;

  return (
    <div className="min-h-dvh w-full bg-muted/30">
      {serverUp && <RoamingRobot baseMood="happy" stayFor={6000} reaction={reaction} />}

      <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-6">
        <div className="flex items-center justify-between gap-3">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => navigate("/")}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Button>
          {config?.testMode && (
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">Test mode: no real money moves</span>
          )}
        </div>

        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><IndianRupee className="h-6 w-6" />Payments</h1>
          <p className="text-sm text-muted-foreground">Pay with Razorpay. Your card or UPI details go to Razorpay, never to this app.</p>
        </div>

        {/* Razorpay's own hosted page for this account. It needs no backend, so it works on the hosted site too. */}
        <Card>
          <CardHeader>
            <CardTitle>Pay with the Razorpay link</CardTitle>
            <CardDescription>Opens Razorpay's own payment page, where you enter any amount. Nothing is typed into Mark.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <a href={PAYMENT_LINK} target="_blank" rel="noopener noreferrer" className={buttonVariants({ className: "w-full cursor-pointer" })}>
              Open Razorpay payment page
              <ExternalLink />
            </a>
            <p className="text-xs text-muted-foreground">Payments made on that page are real, and they are not listed under "My payments" below.</p>
          </CardContent>
        </Card>

        {config === null && <p className="text-sm text-muted-foreground">Checking the payment service... (it may be waking up)</p>}

        {config?.unavailable && (
          <Card>
            <CardHeader><CardTitle>Payments are not available</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              <p>{config.unavailable}</p>
              <p className="text-muted-foreground">Start the razorpay-payment-service (and the auth service) and try again.</p>
              <Button variant="outline" className="w-fit" onClick={() => { setConfig(null); getPaymentConfig().then((c) => { setConfig(c); refreshPayments(); }).catch((e) => setConfig({ unavailable: e.message })); }}>Try again</Button>
            </CardContent>
          </Card>
        )}

        {config && !config.unavailable && (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Choose an amount</CardTitle>
                <CardDescription>Between {rupees(config.minAmount * 100)} and {rupees(config.maxAmount * 100)}.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex flex-wrap gap-2">
                  {config.presets.map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      variant={Number(amount) === preset ? "default" : "outline"}
                      disabled={working}
                      className="cursor-pointer"
                      onClick={() => setAmount(String(preset))}
                    >
                      {rupees(preset * 100)}
                    </Button>
                  ))}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="amount" className="text-sm font-medium">Or type an amount (rupees)</label>
                  <Input
                    id="amount"
                    type="number"
                    inputMode="decimal"
                    min={config.minAmount}
                    max={config.maxAmount}
                    step="0.01"
                    value={amount}
                    disabled={working}
                    onChange={(e) => setAmount(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && !working) handlePay(); }}
                  />
                </div>

                <Button type="button" disabled={working} className="w-full cursor-pointer" onClick={handlePay}>
                  {buttonText}
                </Button>

                {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

                {result && (
                  <div role="status" className={`rounded-lg px-3 py-3 text-sm ${result.status === "PAID" ? "bg-emerald-50 text-emerald-900" : result.status === "FAILED" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>
                    <div className="flex items-center gap-2 font-medium">
                      <StatusBadge status={result.status} />
                      {rupees(result.amount, result.currency)}
                    </div>
                    <p className="mt-1">{result.message}</p>
                    {result.razorpayPaymentId && <p className="mt-1 break-all text-xs opacity-70">Payment id: {result.razorpayPaymentId}</p>}
                  </div>
                )}

                <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  The amount is checked, and the payment is confirmed with Razorpay, by the payment service, not by this page.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>My payments</CardTitle></CardHeader>
              <CardContent>
                {payments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing yet.</p>
                ) : (
                  <ul className="flex flex-col divide-y">
                    {payments.map((payment) => (
                      <li key={payment.razorpayOrderId} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <div className="font-medium">{rupees(payment.amount, payment.currency)}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {new Date(payment.paidOn ?? payment.createdOn).toLocaleString()}
                            {payment.razorpayPaymentId ? ` · ${payment.razorpayPaymentId}` : ""}
                          </div>
                        </div>
                        <StatusBadge status={payment.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}

export default Payments;
