import React, { useEffect, useState } from "react";
import { FiArrowLeft, FiArrowRight, FiLock } from "react-icons/fi";
import { Field, Logo } from "../components/ui";
import { HR_PASSWORD, HR_USERNAME } from "../lib/config";
import { navigate } from "../lib/router";

export default function HrLoginPage({ authed, onSignIn }) {
  const [form, setForm] = useState({ username: "", password: "" });
  const [error, setError] = useState("");

  useEffect(() => {
    if (authed) navigate("/hr");
  }, [authed]);

  function submit(e) {
    e.preventDefault();
    if (!form.username.trim() || !form.password) {
      setError("Enter your username and password.");
      return;
    }
    if (onSignIn(form.username, form.password)) {
      setError("");
      if (!window.location.hash.startsWith("#/hr") || window.location.hash.startsWith("#/hr/login")) navigate("/hr");
    } else {
      setError("That username and password don't match. Please try again.");
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card card">
        <Logo onClick={() => navigate("/")} subtitle="Hiring" />
        <h1>Sign in to your hiring workspace</h1>
        <p className="muted">Manage open roles, review ranked candidates and download reports.</p>
        <form onSubmit={submit} noValidate>
          <Field label="Username" htmlFor="hr-username">
            <input id="hr-username" className="input" autoComplete="username" autoFocus value={form.username} onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))} />
          </Field>
          <Field label="Password" htmlFor="hr-password">
            <input id="hr-password" className="input" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} />
          </Field>
          {error && <div className="alert alert-error compact" role="alert"><FiLock aria-hidden="true" /> {error}</div>}
          <button className="btn btn-primary btn-block btn-lg" type="submit">Sign in <FiArrowRight /></button>
        </form>
        <div className="sample-account">
          <span className="muted small">Exploring Recrify?</span>
          <button type="button" className="link-btn" onClick={() => { setForm({ username: HR_USERNAME, password: HR_PASSWORD }); setError(""); }}>
            Use the sample recruiter account
          </button>
        </div>
        <a className="back-link center" href="#/"><FiArrowLeft /> Back to careers site</a>
      </div>
    </div>
  );
}
