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
                ? <a href="#/hr" className="btn btn-ghost btn-sm">{t("Open workspace")}</a>
                : <a href="#/login" className="btn btn-ghost btn-sm"><FiLock /> {t("Sign in")}</a>}
            </>
          )}
          <LanguageSwitch compact={minimal} />
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter({ variant = "product" }) {
  return (
    <footer className="site-footer">
      <div className="container site-footer-inner">
        {variant === "careers" ? (
          <>
            <span>{t("Powered by")} <a href="#/">Recrify</a></span>
            <a className="muted" href="#/status">{t("Check an application")}</a>
          </>
        ) : (
          <>
            <span>© {new Date().getFullYear()} Recrify. {t("AI-assisted hiring.")}</span>
            <span className="muted">{t("Built by Yaseen Abdelrhman")}</span>
          </>
        )}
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
      <SiteFooter variant={variant} />
    </div>
  );
}
