import React, { useState } from "react";
import { Coffee as CoffeeIcon, ExternalLink, ShieldCheck } from "lucide-react";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";

/** The public payment link of the account (a public address, not a secret). It cannot be given an amount, so the page tells the visitor what to type. */
const PAYMENT_LINK = "https://razorpay.me/@neelu";
const OWNER = "Neelu Sahai";
const FIRST_NAME = "Neelu";
const AVATAR = "https://github.com/temptation4.png?size=72"; // the public GitHub profile picture
const COFFEE_PRICE = 50; // rupees for one coffee
const CUP_CHOICES = [1, 3, 5, 10, 20];

const rupees = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);

/**
 * A public "buy me a coffee" page (no login): pick how many coffees, add a name and a message, and go to Razorpay's own payment page.
 * Razorpay's link takes no amount and no message from outside, so the page copies the note for the visitor to paste, and shows the total to type.
 */
function Coffee() {
  const [cups, setCups] = useState(1);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [step, setStep] = useState("choose"); // "choose" or "pay" (the Razorpay page has been opened)
  const [copied, setCopied] = useState(false);

  const total = cups * COFFEE_PRICE;
  const note = [name.trim() && `From ${name.trim()}`, message.trim()].filter(Boolean).join(": ");

  async function support() {
    let didCopy = false;
    if (note) {
      try {
        await navigator.clipboard.writeText(note);
        didCopy = true;
      } catch {
        didCopy = false; // the clipboard can be blocked: the note is still shown below
      }
    }
    setCopied(didCopy);
    setStep("pay");
    window.open(PAYMENT_LINK, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="min-h-dvh w-full bg-gradient-to-b from-emerald-50 to-muted/30">
      <header className="flex items-center gap-3 border-b bg-background/80 px-4 py-3 backdrop-blur">
        <img src={AVATAR} alt="" className="h-9 w-9 rounded-lg object-cover" />
        <span className="text-lg font-semibold">{OWNER}</span>
      </header>

      <div className="mx-auto grid w-full max-w-4xl gap-4 px-4 py-8 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><CoffeeIcon className="h-5 w-5" />About {OWNER}</CardTitle>
            <CardDescription>Building things for people.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <p>Hey hi 👋</p>
            <p>I'm <b>{OWNER}</b>, a Senior Java backend engineer and tech lead with 11+ years of experience building scalable distributed systems and microservices, and the builder of <b>Mark</b>, a help desk you actually enjoy talking to, with a little 3D robot who reacts to what you type.</p>
            <p>If you like any of my projects, or want to support my work, please consider buying me a coffee/tea. It gives me motivation to keep building and sharing. Thanks a lot for your support! 💚</p>
            <div className="flex flex-wrap gap-4 pt-1">
              <a href="https://github.com/temptation4" target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-4 hover:underline">GitHub</a>
              <a href="https://www.linkedin.com/in/neelu-sahai-6367681b/" target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-4 hover:underline">LinkedIn</a>
            </div>
            <div className="mt-2 border-t pt-3">
              <h2 className="font-semibold">Recent supporters</h2>
              <p className="text-muted-foreground">Be the first to buy {FIRST_NAME} a coffee ☕</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Buy {FIRST_NAME} a coffee ☕</CardTitle>
            <CardDescription>{rupees(COFFEE_PRICE)} for one coffee.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="How many coffees">
              <span className="text-2xl" aria-hidden="true">☕</span>
              <span className="text-muted-foreground">×</span>
              {CUP_CHOICES.map((choice) => (
                <Button
                  key={choice}
                  type="button"
                  variant={cups === choice ? "default" : "outline"}
                  className="h-9 w-9 cursor-pointer rounded-full p-0"
                  aria-pressed={cups === choice}
                  onClick={() => { setCups(choice); setStep("choose"); }}
                >
                  {choice}
                </Button>
              ))}
            </div>

            <Input placeholder="Name or @yoursocial" value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setStep("choose"); }} />
            <textarea
              placeholder="Say something nice..."
              value={message}
              maxLength={200}
              rows={4}
              onChange={(e) => { setMessage(e.target.value); setStep("choose"); }}
              className="w-full resize-none rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />

            <Button type="button" className="w-full cursor-pointer" onClick={support}>
              Support {rupees(total)}
              <ExternalLink />
            </Button>

            {step === "pay" && (
              <div role="status" className="rounded-lg bg-emerald-50 px-3 py-3 text-sm text-emerald-900">
                <p className="font-medium">Razorpay's page opened in a new tab.</p>
                <ol className="mt-1 list-decimal pl-5">
                  <li>Click the big <b>₹0</b> and type <b>{total}</b>.</li>
                  {note && <li>{copied ? "Paste your note into" : "Type your note into"} the <b>Add a note</b> box{copied ? " (it is copied)" : `: "${note}"`}.</li>}
                  <li>Press <b>Pay {rupees(total)}</b>.</li>
                </ol>
              </div>
            )}

            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              You pay on Razorpay's own page. Your card or UPI details never touch this site.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default Coffee;
