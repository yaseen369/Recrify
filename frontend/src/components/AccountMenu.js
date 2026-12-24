import React, { useEffect, useRef, useState } from "react";
import { FiChevronDown, FiLogOut, FiRepeat, FiSettings, FiUserPlus } from "react-icons/fi";
import { t } from "../lib/i18n";

// The account button at the top right of the hiring workspace: who is signed in, account
// settings, switch to another account, and sign out. It works the same on phones.
export default function AccountMenu({ company, session, onSettings, onSwitch, onSignOut }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const isDemo = session?.kind !== "company";
  const name = company?.name || "";
  const email = session?.company?.email || company?.email || "";

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("touchstart", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("touchstart", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const pick = (fn) => () => { setOpen(false); fn(); };
  return (
    <div className="account-menu" ref={ref}>
      <button
        type="button"
        className="account-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("Account menu")}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="avatar" aria-hidden="true">{(name || "R").trim()[0]?.toUpperCase()}</span>
        <span className="hide-mobile small account-name" dir="auto">{name}</span>
        <FiChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div className="account-pop" role="menu">
          <div className="account-who">
            <strong dir="auto">{name}</strong>
            <span className="small muted">
              {isDemo ? t("Demo workspace. Data stays in this browser.") : <>{t("Signed in as")} <span className="ltr-inline">{email}</span></>}
            </span>
          </div>
          <button type="button" role="menuitem" onClick={pick(onSettings)}><FiSettings aria-hidden="true" /> {t("Account settings")}</button>
          {isDemo ? (
            <>
              <a role="menuitem" href="#/signup" onClick={() => setOpen(false)}><FiUserPlus aria-hidden="true" /> {t("Create your company account")}</a>
              <button type="button" role="menuitem" onClick={pick(onSwitch)}><FiRepeat aria-hidden="true" /> {t("Sign in to another account")}</button>
              <button type="button" role="menuitem" className="danger-text" onClick={pick(onSignOut)}><FiLogOut aria-hidden="true" /> {t("Leave demo")}</button>
            </>
          ) : (
            <>
              <button type="button" role="menuitem" onClick={pick(onSwitch)}><FiRepeat aria-hidden="true" /> {t("Switch account")}</button>
              <button type="button" role="menuitem" className="danger-text" onClick={pick(onSignOut)}><FiLogOut aria-hidden="true" /> {t("Sign out")}</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
