import React, { useEffect, useState } from "react";
import { FiCheckCircle, FiMail, FiAlertCircle, FiMessageCircle } from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { Field, Spinner } from "../components/ui";
import { publicApi } from "../lib/api";
import { SUPPORT_EMAIL, SUPPORT_WHATSAPP } from "../lib/content";
import { getLang, t } from "../lib/i18n";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KINDS = ["contact", "complaint", "feedback"];

// The message as the visitor wrote it, ready to send by email or WhatsApp.
export function composeMessage({ kindLabel, name, email, subject, reference, message }) {
  const lines = [
    `${t("Message type")}: ${kindLabel}`,
    name ? `${t("Name")}: ${name}` : "",
    `${t("Email")}: ${email}`,
    reference ? `${t("Application reference")}: ${reference}` : "",
    "",
    message,
  ].filter((l, i) => l !== "" || i === 4);
  const title = subject || `${kindLabel} · Recrify`;
  return { title, text: lines.join("\n") };
}

export function channelLinks(msg) {
  return {
    email: SUPPORT_EMAIL ? `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(msg.title)}&body=${encodeURIComponent(msg.text)}` : "",
    whatsapp: SUPPORT_WHATSAPP ? `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(`${msg.title}\n\n${msg.text}`)}` : "",
  };
}

// One form for questions, complaints and feedback. With ?company=slug it goes to that company's
// inbox in its workspace; otherwise to the Recrify team.
export default function ContactPage({ kind: initialKind, companySlug, reference: initialRef, demoCompanyName }) {
  const [kind, setKind] = useState(KINDS.includes(initialKind) ? initialKind : "contact");
  const [toCompany, setToCompany] = useState(Boolean(companySlug));
  const [channel, setChannel] = useState(SUPPORT_EMAIL ? "email" : "whatsapp");
  const [company, setCompany] = useState(companySlug === "demo" ? { name: demoCompanyName, slug: "demo" } : null);
  const [form, setForm] = useState({ name: "", email: "", subject: "", reference: initialRef || "", message: "", website: "" });
  const [touched, setTouched] = useState({});
  const [state, setState] = useState({ sending: false, error: "", sent: null });

  useEffect(() => { setKind(KINDS.includes(initialKind) ? initialKind : "contact"); }, [initialKind]);
  useEffect(() => { setToCompany(Boolean(companySlug)); }, [companySlug]);
  useEffect(() => {
    if (!companySlug || companySlug === "demo") return undefined;
    let alive = true;
    publicApi.company(companySlug)
      .then((d) => { if (alive) setCompany(d.company || { name: companySlug, slug: companySlug }); })
      .catch(() => { if (alive) setCompany({ name: companySlug, slug: companySlug }); });
    return () => { alive = false; };
  }, [companySlug]);

  const errors = {
    email: EMAIL_RE.test(form.email.trim()) ? "" : t("Please enter a valid email address."),
    message: form.message.trim().length >= 10 ? "" : t("Please write a little more, at least 10 characters."),
  };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const kindLabel = { contact: t("A question"), complaint: t("A complaint"), feedback: t("Feedback") };
  const sendingTo = toCompany && company ? company.name : "Recrify";

  const viaChannel = !toCompany && (SUPPORT_EMAIL || SUPPORT_WHATSAPP);

  const submit = async (e) => {
    e.preventDefault();
    setTouched({ email: true, message: true });
    if (errors.email || errors.message) return;
    const payload = {
      kind, name: form.name.trim(), email: form.email.trim(), subject: form.subject.trim(),
      reference: form.reference.trim(), message: form.message.trim(), website: form.website,
      companySlug: toCompany && companySlug ? companySlug : "", language: getLang(),
    };
    if (viaChannel) {
      // Open the visitor's own mail app or WhatsApp right away (browsers allow this only straight
      // from the click), with the message filled in. A copy is saved too, so nothing is lost.
      const links = channelLinks(composeMessage({ ...payload, kindLabel: kindLabel[kind] }));
      const link = links[channel];
      if (channel === "whatsapp") window.open(link, "_blank", "noopener");
      else { const a = document.createElement("a"); a.href = link; a.click(); }
      setState({ sending: false, error: "", sent: { via: channel, link, to: "Recrify" } });
      publicApi.message(payload).catch(() => {});
      return;
    }
    setState({ sending: true, error: "", sent: null });
    try {
      const res = await publicApi.message(payload);
      setState({ sending: false, error: "", sent: { reference: res.reference, to: sendingTo } });
    } catch (err) {
      setState({ sending: false, error: err.message, sent: null });
    }
  };

  return (
    <PublicLayout back="/">
      <div className="container narrow section">
        <div className="apply-head">
          <h1>{t("Contact us")}</h1>
          <p className="muted">{t("Send a question, a complaint or feedback by email or WhatsApp. We read every message.")}</p>
          {SUPPORT_EMAIL && (
            <p className="contact-email"><FiMail aria-hidden="true" /> {t("Email")}: <a className="link ltr-inline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>
          )}
          {SUPPORT_WHATSAPP && (
            <p className="contact-email"><FiMessageCircle aria-hidden="true" /> WhatsApp: <a className="link ltr-inline" href={`https://wa.me/${SUPPORT_WHATSAPP}`} target="_blank" rel="noopener noreferrer" dir="ltr">+{SUPPORT_WHATSAPP}</a></p>
          )}
        </div>
        {state.sent ? (
          <div className="card done-card" role="status">
            <FiCheckCircle className="done-icon" aria-hidden="true" />
            {state.sent.via ? (
              <>
                <h2>{state.sent.via === "whatsapp" ? t("Your message is ready in WhatsApp") : t("Your message is ready in your mail app")}</h2>
                <p>{t("Press Send there to send it. We'll reply as soon as we can.")}</p>
                <p className="small muted">{t("If nothing opened, use this button.")}</p>
                <div className="center-actions">
                  <a className="btn btn-primary" href={state.sent.link} target={state.sent.via === "whatsapp" ? "_blank" : undefined} rel="noopener noreferrer">
                    {state.sent.via === "whatsapp" ? <><FiMessageCircle aria-hidden="true" /> {t("Open WhatsApp")}</> : <><FiMail aria-hidden="true" /> {t("Open my mail app")}</>}
                  </a>
                  <button type="button" className="btn btn-secondary" onClick={() => { setState({ sending: false, error: "", sent: null }); }}>{t("Edit the message")}</button>
                </div>
              </>
            ) : (
              <>
                <h2>{t("Message sent")}</h2>
                <p>{t("Thank you. {to} will reply to {email}.", { to: state.sent.to, email: form.email.trim() })}</p>
                <p className="small muted">{t("Your message reference: {ref}", { ref: state.sent.reference })}</p>
                <div className="center-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => { setForm((f) => ({ ...f, subject: "", message: "" })); setTouched({}); setState({ sending: false, error: "", sent: null }); }}>{t("Send another message")}</button>
                  <a className="btn btn-ghost" href="#/">{t("Go to the home page")}</a>
                </div>
              </>
            )}
          </div>
        ) : (
          <form className="card form-card" onSubmit={submit} noValidate>
            <fieldset className="field pill-field">
              <legend className="pill-legend">{t("What is it about?")}</legend>
              <div className="pill-group">
                {KINDS.map((k) => (
                  <label key={k} className={`pill ${kind === k ? "is-on" : ""}`}>
                    <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} /> {kindLabel[k]}
                  </label>
                ))}
              </div>
            </fieldset>
            {companySlug && (
              <fieldset className="field pill-field">
                <legend className="pill-legend">{t("Send to")}</legend>
                <div className="pill-group">
                  <label className={`pill ${toCompany ? "is-on" : ""}`}>
                    <input type="radio" name="to" checked={toCompany} onChange={() => setToCompany(true)} /> {company ? company.name : <Spinner size={14} />}
                  </label>
                  <label className={`pill ${!toCompany ? "is-on" : ""}`}>
                    <input type="radio" name="to" checked={!toCompany} onChange={() => setToCompany(false)} /> {t("The Recrify team")}
                  </label>
                </div>
              </fieldset>
            )}
            <div className="grid-2">
              <Field label={t("Your name")} htmlFor="c-name" optional>
                <input id="c-name" className="input" value={form.name} onChange={set("name")} autoComplete="name" maxLength={200} />
              </Field>
              <Field label={t("Your email")} htmlFor="c-email" error={touched.email && errors.email}>
                <input id="c-email" className="input ltr" type="email" value={form.email} onChange={set("email")} onBlur={() => setTouched((x) => ({ ...x, email: true }))} autoComplete="email" maxLength={254} required />
              </Field>
            </div>
            <Field label={t("Subject")} htmlFor="c-subject" optional>
              <input id="c-subject" className="input" value={form.subject} onChange={set("subject")} maxLength={200} />
            </Field>
            <Field label={t("Application reference")} htmlFor="c-ref" optional hint={t("If it's about an application, the reference you got after applying.")}>
              <input id="c-ref" className="input ltr" value={form.reference} onChange={set("reference")} maxLength={120} autoComplete="off" />
            </Field>
            <Field label={t("Message")} htmlFor="c-message" error={touched.message && errors.message}>
              <textarea id="c-message" className="textarea" rows={6} value={form.message} onChange={set("message")} onBlur={() => setTouched((x) => ({ ...x, message: true }))} maxLength={5000} required />
            </Field>
            <div className="visually-hidden" aria-hidden="true">
              <label htmlFor="c-website">Website</label>
              <input id="c-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} />
            </div>
            {viaChannel && SUPPORT_EMAIL && SUPPORT_WHATSAPP && (
              <fieldset className="field pill-field">
                <legend className="pill-legend">{t("Send it by")}</legend>
                <div className="pill-group">
                  <label className={`pill ${channel === "email" ? "is-on" : ""}`}>
                    <input type="radio" name="channel" checked={channel === "email"} onChange={() => setChannel("email")} /> <FiMail aria-hidden="true" /> {t("Email")}
                  </label>
                  <label className={`pill ${channel === "whatsapp" ? "is-on" : ""}`}>
                    <input type="radio" name="channel" checked={channel === "whatsapp"} onChange={() => setChannel("whatsapp")} /> <FiMessageCircle aria-hidden="true" /> WhatsApp
                  </label>
                </div>
                <p className="field-hint">{channel === "whatsapp" ? t("WhatsApp opens with your message filled in. Press Send there.") : t("Your mail app opens with your message filled in. Press Send there.")}</p>
              </fieldset>
            )}
            {toCompany && <p className="field-hint">{t("Your message goes to the company's inbox on Recrify, and they reply by email.")}</p>}
            {state.error && <div className="alert alert-error" role="alert"><FiAlertCircle aria-hidden="true" /><div><strong>{state.error}</strong></div></div>}
            <p className="small muted">{t("We use your details only to answer you. See the")} <a className="link" href="#/privacy">{t("Privacy policy")}</a>.</p>
            <div className="form-actions">
              <button type="submit" className="btn btn-primary" disabled={state.sending}>
                {state.sending ? <Spinner size={16} /> : viaChannel && channel === "whatsapp" ? <FiMessageCircle aria-hidden="true" /> : <FiMail aria-hidden="true" />}{" "}
                {viaChannel ? (channel === "whatsapp" ? t("Continue in WhatsApp") : t("Continue in my mail app")) : t("Send to {to}", { to: sendingTo })}
              </button>
            </div>
          </form>
        )}
      </div>
    </PublicLayout>
  );
}
