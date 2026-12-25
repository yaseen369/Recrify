import React, { useState } from "react";
import { FiAlertTriangle, FiLogOut, FiMail, FiRepeat, FiTrash2, FiUserPlus, FiUsers } from "react-icons/fi";
import { ConfirmDialog, CopyButton, Field, Spinner } from "../../components/ui";
import { useToast } from "../../components/Toasts";
import { accountApi } from "../../lib/api";
import { LANGUAGES } from "../../lib/config";
import { careersUrl } from "../../lib/workspace";
import { interviewLangFor, t, useI18n } from "../../lib/i18n";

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
  const { lang } = useI18n();
  const you = company.you || { kind: "owner", email: company.email, name: "" };
  const isOwner = you.kind === "owner";
  const [notify, setNotify] = useState(company.notifyCandidates !== false);
  const [savingNotify, setSavingNotify] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteLang, setInviteLang] = useState(() => interviewLangFor(lang));
  const [inviting, setInviting] = useState(false);
  const [inviteLink, setInviteLink] = useState("");
  const [removeTarget, setRemoveTarget] = useState(null);
  const [removing, setRemoving] = useState(false);
  const team = ws.team || [];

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

  async function saveNotify(next) {
    setNotify(next);
    setSavingNotify(true);
    try {
      const updated = await ws.actions.updateCompany({ notifyCandidates: next });
      onSessionChange({ ...session, company: updated });
      toast.success(next ? t("Applicants will get an email when you move them to another stage.") : t("Applicants won't be emailed when you move them."));
    } catch (err) {
      setNotify(!next);
      toast.error(err.message);
    } finally {
      setSavingNotify(false);
    }
  }

  async function invite(e) {
    e.preventDefault();
    const email = inviteEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast.error(t("Enter a valid work email.")); return; }
    setInviting(true);
    setInviteLink("");
    try {
      const res = await ws.actions.invite(email, inviteLang);
      setInviteEmail("");
      if (res.sent) toast.success(t("Invite sent to {email}. It's valid for 7 days.", { email }));
      else { setInviteLink(res.link || ""); toast.success(t("Invite ready. Send {email} the link below.", { email })); }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setInviting(false);
    }
  }

  async function removeMember() {
    if (!removeTarget) return;
    setRemoving(true);
    try {
      await ws.actions.removeMember(removeTarget.id);
      const leaving = removeTarget.id === you.id;
      setRemoveTarget(null);
      if (leaving) { onSignOut("switch"); return; }
      toast.success(t("{name} was removed from the team.", { name: removeTarget.name || removeTarget.email }));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRemoving(false);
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
        <p className="muted small">{t("Signed in as")} <strong className="ltr-inline">{you.email || company.email}</strong>{!isOwner && <> · {t("team member of {company}", { company: company.name })}</>}</p>
        <div className="path-actions">
          <button className="btn btn-secondary" onClick={() => onSignOut("switch")}><FiRepeat aria-hidden="true" /> {t("Switch account")}</button>
          <button className="btn btn-ghost danger-text" onClick={() => onSignOut()}><FiLogOut aria-hidden="true" /> {t("Sign out")}</button>
        </div>
        <p className="muted small">{isOwner ? t("To delete your company and all its data, see Delete account at the bottom of this page.") : t("Only the account owner can change the company's details or delete the account.")}</p>
      </section>

      <section className="panel stack team-panel">
        <h2><FiUsers aria-hidden="true" /> {t("Team")}</h2>
        <p className="muted small">{t("Everyone on the team sees the same roles and candidates. Only the owner can change company details, invite people or delete the account.")}</p>
        <ul className="team-list">
          <li><span className="avatar avatar-sm" aria-hidden="true">{(company.name || "?").slice(0, 1).toUpperCase()}</span><span><strong className="ltr-inline">{company.email}</strong><span className="muted small"> · {t("Owner")}</span></span></li>
          {team.map((m) => (
            <li key={m.id}>
              <span className="avatar avatar-sm" aria-hidden="true">{(m.name || m.email || "?").slice(0, 1).toUpperCase()}</span>
              <span><strong dir="auto">{m.name || m.email}</strong> <span className="muted small ltr-inline">{m.email}</span>{m.id === you.id && <span className="muted small"> · {t("you")}</span>}</span>
              {(isOwner || m.id === you.id) && (
                <button className="btn btn-ghost btn-sm danger-text" onClick={() => setRemoveTarget(m)}><FiTrash2 aria-hidden="true" /> {m.id === you.id ? t("Leave the team") : t("Remove")}</button>
              )}
            </li>
          ))}
        </ul>
        {isOwner && (
          <form className="stack" onSubmit={invite}>
            <div className="grid-2">
              <Field label={t("Invite a colleague by email")} htmlFor="inv-email">
                <input id="inv-email" className="input ltr" type="email" inputMode="email" autoComplete="off" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
              </Field>
              <Field label={t("Invite language")} htmlFor="inv-lang">
                <select id="inv-lang" className="input" value={inviteLang} onChange={(e) => setInviteLang(e.target.value)}>
                  <option value="en-US">English</option>
                  <option value="ar-SA">العربية</option>
                </select>
              </Field>
            </div>
            <div className="form-actions end">
              <button className="btn btn-primary" type="submit" disabled={inviting || !inviteEmail.trim()}>{inviting ? <Spinner /> : <><FiUserPlus aria-hidden="true" /> {t("Send invite")}</>}</button>
            </div>
            {inviteLink && (
              <Field label={t("Invite link")} htmlFor="inv-link" hint={t("Email isn't set up yet, so send this link yourself. It works once and expires in 7 days.")}>
                <div className="inline-input">
                  <input id="inv-link" className="input ltr" readOnly value={inviteLink} />
                  <CopyButton text={inviteLink} />
                </div>
              </Field>
            )}
          </form>
        )}
      </section>

      {isOwner && (
        <section className="panel stack">
          <h2><FiMail aria-hidden="true" /> {t("Emails to applicants")}</h2>
          <label className="check-row">
            <input type="checkbox" checked={notify} disabled={savingNotify} onChange={(e) => saveNotify(e.target.checked)} />
            <span>{t("Email applicants when they apply and when you move them to another stage (shortlisted, interview, offer, hired or not moving forward).")}</span>
          </label>
          <p className="muted small">{t("Emails go out in the language they applied in, only to people who applied through your careers page, and only once email is set up for Recrify.")}</p>
        </section>
      )}

      {isOwner && (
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
      )}

      <form className="panel stack" onSubmit={changePassword}>
        <h2>{t("Password")}</h2>
        <p className="muted small">{t("Signed in as {email}", { email: you.email || company.email })}</p>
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

      {isOwner && (
        <section className="panel stack danger-panel">
          <h2><FiAlertTriangle /> {t("Delete account")}</h2>
          <p className="muted small">{t("Deletes your company, roles, candidates and their resumes for good. Your careers page stops working.")}</p>
          <div><button className="btn btn-danger" onClick={() => { setDeletePw(""); setDeleteOpen(true); }}>{t("Delete my company account")}</button></div>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(removeTarget)}
        busy={removing}
        title={removeTarget && removeTarget.id === you.id ? t("Leave the team?") : t("Remove {name} from the team?", { name: removeTarget?.name || removeTarget?.email || "" })}
        message={removeTarget && removeTarget.id === you.id ? t("You'll be signed out and won't see this company's roles any more.") : t("They'll be signed out and can't see your roles or candidates any more.")}
        confirmLabel={removeTarget && removeTarget.id === you.id ? t("Leave the team") : t("Remove")}
        onConfirm={removeMember}
        onCancel={() => setRemoveTarget(null)}
      />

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
