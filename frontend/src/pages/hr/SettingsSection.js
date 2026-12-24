import React, { useState } from "react";
import { FiAlertTriangle, FiLogOut, FiRepeat } from "react-icons/fi";
import { ConfirmDialog, CopyButton, Field, Spinner } from "../../components/ui";
import { useToast } from "../../components/Toasts";
import { accountApi } from "../../lib/api";
import { LANGUAGES } from "../../lib/config";
import { careersUrl } from "../../lib/workspace";
import { t } from "../../lib/i18n";

export default function SettingsSection({ ws, company, session, onSessionChange, onSignOut }) {
  const toast = useToast();
  const isDemo = company.slug === "demo";
  const [profile, setProfile] = useState({ name: company.name || "", about: company.about || "", website: company.website || "", defaultLanguage: company.defaultLanguage || "en-US" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [pw, setPw] = useState({ current: "", next: "" });
  const [savingPw, setSavingPw] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePw, setDeletePw] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  if (isDemo) {
    return (
      <div className="panel">
        <h2>{t("This is the demo workspace")}</h2>
        <p className="muted">{t("Its data is kept only in this browser. Create a free company account to get your own careers page, keep your candidates on every device and invite applicants.")}</p>
        <div className="path-actions">
          <a className="btn btn-primary" href="#/signup">{t("Create a company account")}</a>
          <button className="btn btn-secondary" onClick={() => setResetOpen(true)}>{t("Reset the demo")}</button>
          <button className="btn btn-ghost" onClick={() => onSignOut("switch")}>{t("Sign in to another account")}</button>
          <button className="btn btn-ghost danger-text" onClick={() => onSignOut()}>{t("Leave demo")}</button>
        </div>
        <ConfirmDialog
          open={resetOpen}
          title={t("Reset the demo?")}
          message={t("This brings back the sample roles and applicants and removes anything you added or changed in the demo on this browser.")}
          confirmLabel={t("Reset the demo")}
          onCancel={() => setResetOpen(false)}
          onConfirm={async () => { await ws.actions.resetDemo(); setResetOpen(false); toast.success(t("The demo is back to its sample data.")); }}
        />
      </div>
    );
  }

  async function saveProfile(e) {
    e.preventDefault();
    if (profile.name.trim().length < 2) { toast.error(t("Enter your company's name.")); return; }
    setSavingProfile(true);
    try {
      const updated = await ws.actions.updateCompany({ name: profile.name.trim(), about: profile.about, website: profile.website.trim(), defaultLanguage: profile.defaultLanguage });
      onSessionChange({ ...session, company: updated });
      toast.success(t("Company details saved."));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingProfile(false);
    }
  }

  async function changePassword(e) {
    e.preventDefault();
    if (pw.next.length < 8) { toast.error(t("Use at least 8 characters.")); return; }
    setSavingPw(true);
    try {
      const res = await accountApi.changePassword(session.token, { current: pw.current, new: pw.next });
      onSessionChange({ kind: "company", token: res.token, company: res.company });
      setPw({ current: "", next: "" });
      toast.success(t("Password changed. Other devices have been signed out."));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingPw(false);
    }
  }

  async function deleteAccount() {
    setDeleting(true);
    try {
      await accountApi.deleteAccount(session.token, { password: deletePw });
      setDeleteOpen(false);
      onSignOut("deleted");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="stack-lg settings">
      <section className="panel stack account-panel">
        <h2>{t("Your account")}</h2>
        <p className="muted small">{t("Signed in as")} <strong className="ltr-inline">{session?.company?.email || company.email}</strong></p>
        <div className="path-actions">
          <button className="btn btn-secondary" onClick={() => onSignOut("switch")}><FiRepeat aria-hidden="true" /> {t("Switch account")}</button>
          <button className="btn btn-ghost danger-text" onClick={() => onSignOut()}><FiLogOut aria-hidden="true" /> {t("Sign out")}</button>
        </div>
        <p className="muted small">{t("To delete your company and all its data, see Delete account at the bottom of this page.")}</p>
      </section>
      <form className="panel stack" onSubmit={saveProfile}>
        <h2>{t("Company")}</h2>
        <Field label={t("Company name")} htmlFor="set-name">
          <input id="set-name" className="input" dir="auto" value={profile.name} onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))} />
        </Field>
        <Field label={t("About your company")} htmlFor="set-about" optional hint={t("Shown at the top of your careers page. Two or three sentences work well.")}>
          <textarea id="set-about" className="textarea" dir="auto" rows={4} maxLength={2000} value={profile.about} onChange={(e) => setProfile((p) => ({ ...p, about: e.target.value }))} />
        </Field>
        <div className="grid-2">
          <Field label={t("Website")} htmlFor="set-web" optional>
            <input id="set-web" className="input ltr" placeholder="https://" value={profile.website} onChange={(e) => setProfile((p) => ({ ...p, website: e.target.value }))} />
          </Field>
          <Field label={t("Default interview language")} htmlFor="set-lang">
            <select id="set-lang" className="input" value={profile.defaultLanguage} onChange={(e) => setProfile((p) => ({ ...p, defaultLanguage: e.target.value }))}>
              {LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
          </Field>
        </div>
        <Field label={t("Careers page link")} htmlFor="set-link" hint={t("This link stays the same even if you rename your company.")}>
          <div className="inline-input">
            <input id="set-link" className="input ltr" readOnly value={careersUrl(company.slug)} />
            <CopyButton text={careersUrl(company.slug)} />
          </div>
        </Field>
        <div className="form-actions end">
          <button className="btn btn-primary" type="submit" disabled={savingProfile}>{savingProfile ? <Spinner /> : t("Save changes")}</button>
        </div>
      </form>

      <form className="panel stack" onSubmit={changePassword}>
        <h2>{t("Password")}</h2>
        <p className="muted small">{t("Signed in as {email}", { email: company.email })}</p>
        <div className="grid-2">
          <Field label={t("Current password")} htmlFor="pw-cur">
            <input id="pw-cur" className="input ltr" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw((p) => ({ ...p, current: e.target.value }))} />
          </Field>
          <Field label={t("New password")} htmlFor="pw-new" hint={t("At least 8 characters.")}>
            <input id="pw-new" className="input ltr" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))} />
          </Field>
        </div>
        <div className="form-actions end">
          <button className="btn btn-secondary" type="submit" disabled={savingPw || !pw.current || !pw.next}>{savingPw ? <Spinner /> : t("Change password")}</button>
        </div>
      </form>

      <section className="panel stack danger-panel">
        <h2><FiAlertTriangle /> {t("Delete account")}</h2>
        <p className="muted small">{t("Deletes your company, roles, candidates and their resumes for good. Your careers page stops working.")}</p>
        <div><button className="btn btn-danger" onClick={() => { setDeletePw(""); setDeleteOpen(true); }}>{t("Delete my company account")}</button></div>
      </section>

      <ConfirmDialog
        open={deleteOpen}
        busy={deleting}
        title={t("Delete your company account?")}
        message={(
          <span className="stack">
            <span>{t("Everything will be deleted for good, including all candidates. Enter your password to confirm.")}</span>
            <input className="input ltr" type="password" aria-label={t("Password")} value={deletePw} onChange={(e) => setDeletePw(e.target.value)} autoComplete="current-password" />
          </span>
        )}
        confirmLabel={t("Delete everything")}
        onConfirm={() => { if (deletePw) deleteAccount(); }}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
