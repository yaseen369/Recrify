import React from "react";
import { FiLock } from "react-icons/fi";
import { Logo } from "./ui";
import { navigate } from "../lib/router";

export function SiteHeader({ minimal = false, children }) {
  return (
    <header className="site-header">
      <div className="container site-header-inner">
        <Logo onClick={() => navigate("/")} subtitle="Careers" />
        <nav className="site-nav" aria-label="Main">
          {children}
          {!minimal && (
            <>
              <a href="#/" className="nav-link">Open roles</a>
              <a href="#/hr" className="btn btn-ghost btn-sm"><FiLock /> Recruiter sign in</a>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container site-footer-inner">
        <span>© {new Date().getFullYear()} Recrify. AI-assisted hiring.</span>
        <span className="muted">Built by Yaseen Abdelrhman</span>
      </div>
    </footer>
  );
}

export function PublicLayout({ children, minimalHeader, headerExtra }) {
  return (
    <div className="public-shell">
      <SiteHeader minimal={minimalHeader}>{headerExtra}</SiteHeader>
      <main className="public-main">{children}</main>
      <SiteFooter />
    </div>
  );
}
