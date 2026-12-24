import React from "react";
import { FiGlobe, FiLock } from "react-icons/fi";
import { Logo } from "./ui";
import { readSession } from "../lib/workspace";
import { PageBack } from "./BackButton";
import { t, useI18n } from "../lib/i18n";

export function LanguageSwitch({ compact = false }) {
  const { lang, setLang } = useI18n();
  const next = lang === "ar" ? "en" : "ar";
  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm lang-switch"
      onClick={() => setLang(next)}
      lang={next}
      aria-label={next === "ar" ? "التبديل إلى العربية" : "Switch to English"}
    >
      <FiGlobe aria-hidden="true" /> {compact ? (next === "ar" ? "ع" : "EN") : next === "ar" ? "العربية" : "English"}
    </button>
  );
}

function CompanyMark({ company, href }) {
  const name = company?.name || "";
  return (
    <a className="logo company-logo" href={href}>
      <span className="company-mark" aria-hidden="true">{(name.trim()[0] || "?").toUpperCase()}</span>
      <span className="logo-text">{name}<small>{t("Careers")}</small></span>
    </a>
  );
}

// variant: "product" (Recrify's own pages) or "careers" (a company's careers site)
export function SiteHeader({ minimal = false, children, company, variant = "product" }) {
  const careersHome = company ? `#/c/${encodeURIComponent(company.slug)}` : "#/c/demo";
  // The sample company is part of Recrify itself, so its name goes back to Recrify's main page.
  // A real company's name keeps its candidates on that company's own careers page.
  const markHref = company?.slug === "demo" ? "#/" : careersHome;
  const signedIn = variant === "product" && !minimal ? readSession() : null;
  return (
    <header className="site-header">
      <div className="container site-header-inner">
        {variant === "careers" && company
          ? <CompanyMark company={company} href={markHref} />
          : <Logo />}
        <nav className="site-nav" aria-label={t("Main")}>
          {children}
          {!minimal && variant === "careers" && <a href={careersHome} className="nav-link hide-mobile">{t("Open roles")}</a>}
          {!minimal && variant === "product" && (
            <>
              <a href="#/jobs" className="nav-link">{t("Find a job")}</a>
              <a href="#/signup" className="nav-link hide-mobile">{t("Post a job")}</a>
              {signedIn
                ? (
                  <>
                    <a href="#/hr" className="btn btn-ghost btn-sm">{t("Open workspace")}</a>
                    <button type="button" className="nav-link link-btn-plain hide-mobile" onClick={() => window.dispatchEvent(new Event("recrify:signout"))}>
                      {signedIn.kind === "demo" ? t("Leave demo") : t("Sign out")}
                    </button>
                  </>
                )
                : <a href="#/login" className="btn btn-ghost btn-sm"><FiLock /> {t("Sign in")}</a>}
            </>
          )}
          <LanguageSwitch compact={minimal} />
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter({ variant = "product", company }) {
  const slug = company?.slug;
  const forCompany = variant === "careers" && slug;
  const contact = forCompany ? `#/contact?company=${encodeURIComponent(slug)}` : "#/contact";
  return (
    <footer className="site-footer">
      <div className="container site-footer-inner">
        <nav className="footer-links" aria-label={t("More from Recrify")}>
          {forCompany ? (
            <>
              <a href={contact}>{t("Contact {company}", { company: company.name })}</a>
              <a href={`${contact}&kind=complaint`}>{t("Report a problem")}</a>
              <a href="#/status">{t("Check an application")}</a>
            </>
          ) : (
            <>
              <a href="#/help">{t("Help")}</a>
              <a href="#/faq">{t("FAQ")}</a>
              <a href="#/contact">{t("Contact us")}</a>
              <a href="#/complaints">{t("Complaints")}</a>
              <a href="#/feedback">{t("Feedback")}</a>
              <a href="#/about">{t("About")}</a>
            </>
          )}
          <a href="#/privacy">{t("Privacy policy")}</a>
          <a href="#/terms">{t("Terms of use")}</a>
          {forCompany && <a href="#/help">{t("Help")}</a>}
        </nav>
        <div className="footer-meta">
          {variant === "careers"
            ? <span>{t("Powered by")} <a href="#/">Recrify</a></span>
            : <span>© {new Date().getFullYear()} Recrify. {t("AI-assisted hiring.")}</span>}
          <span className="muted">{t("Built by")} <a className="link" href="https://yaseen369.github.io" target="_blank" rel="noopener noreferrer">Yaseen Abdelrhman</a></span>
        </div>
      </div>
    </footer>
  );
}

// back: where the Back button goes when there's no earlier page ("/jobs"), or { onClick } to handle it.
export function PublicLayout({ children, minimalHeader, headerExtra, company, variant = "product", back }) {
  const backProps = typeof back === "string" ? { fallback: back } : back;
  return (
    <div className="public-shell">
      <SiteHeader minimal={minimalHeader} company={company} variant={variant}>{headerExtra}</SiteHeader>
      <main className="public-main">
        {backProps && <PageBack {...backProps} />}
        {children}
      </main>
      <SiteFooter variant={variant} company={company} />
    </div>
  );
}
