import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageShell } from "@/components/PageShell";
import { SocialStrip } from "@/components/SocialStrip";
import { Mail, Send } from "lucide-react";
import { playClick } from "@/lib/sound";
import { SUPPORT_EMAIL, supportDraftUrl } from "@/lib/contact";
import { pageSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/contact")({
  head: () =>
    pageSeoHead({
      path: "/contact",
      title: "Contact Dynamon Universe — Build Feedback & Community Support",
      description:
        "Contact Dynamon Universe with build feedback, technical issues, requests, or community questions about Dynamons World editions.",
    }),
  component: Contact,
});

function Contact() {
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.message.trim()) return;
    window.open(supportDraftUrl(form.name, form.email, form.message), "_self");
  };
  return (
    <PageShell>
      <section className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="route-hero min-w-0">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.3em] text-primary-ink">
            <span className="inline-block h-px w-8 bg-primary" aria-hidden />
            Get in touch
          </p>
          <h1 className="mt-4 font-display text-4xl font-black uppercase tracking-tight text-balance sm:text-5xl">
            {"Say hello."}
          </h1>
          <p className="mt-4 leading-relaxed text-muted-foreground text-pretty">
            Found a bug? Want a mod we haven&apos;t made yet? Making videos and want to work
            together? The same people who test the mods read these messages &mdash; not a robot. To
            help us fix things fast, tell us three things: which mod, which phone you use, and what
            went wrong. Want a quicker reply? Message us on WhatsApp or Telegram instead.
          </p>
          <div className="mt-6">
            <SocialStrip variant="compact" />
          </div>
        </div>

        <form onSubmit={submit} className="edge-light min-w-0 rounded-3xl glass p-6 sm:p-8">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="contact-name" className="sr-only">
                Your name
              </label>
              <input
                id="contact-name"
                name="name"
                autoComplete="name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Your name"
                className="control-input w-full rounded-xl border px-4 py-3 text-sm outline-none transition-colors focus:border-primary"
              />
            </div>
            <div>
              <label htmlFor="contact-email" className="sr-only">
                Your email
              </label>
              <input
                id="contact-email"
                name="email"
                autoComplete="email"
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="Your email (so we can reply)"
                className="control-input w-full rounded-xl border px-4 py-3 text-sm outline-none transition-colors focus:border-primary"
              />
            </div>
          </div>
          <label htmlFor="contact-message" className="sr-only">
            Message
          </label>
          <textarea
            id="contact-message"
            name="message"
            required
            rows={6}
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            placeholder="Which mod, which phone, and what happened?"
            className="control-input mt-4 w-full resize-none rounded-xl border px-4 py-3 text-sm outline-none transition-colors focus:border-primary"
          />
          <button
            type="submit"
            onMouseDown={playClick}
            className="press mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-primary-foreground glow-primary transition-[filter] hover:brightness-110"
            style={{ background: "var(--gradient-primary)" }}
          >
            <Send className="h-4 w-4" /> Open email draft
          </button>
          <p className="mt-3 text-center text-xs text-muted-foreground">
            This opens your email app. Send the draft there to deliver your message. Your text stays
            here if no email app is available.
          </p>
          <p className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <Mail className="h-3 w-3" /> Or email{" "}
            <a className="text-primary-ink underline" href={`mailto:${SUPPORT_EMAIL}`}>
              {SUPPORT_EMAIL}
            </a>
          </p>
        </form>
      </section>
    </PageShell>
  );
}
