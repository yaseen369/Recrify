import React from "react";
import { FiArrowLeft } from "react-icons/fi";
import { goBack } from "../lib/router";
import { t } from "../lib/i18n";

// One Back button for every inner page. It returns to the previous page in this tab, or to
// `fallback` when the page was opened directly. The arrow flips in Arabic (right to left).
export function BackButton({ fallback = "/", onClick, label }) {
  return (
    <button type="button" className="back-btn" onClick={onClick || (() => goBack(fallback))}>
      <FiArrowLeft className="flip-rtl" aria-hidden="true" /> {label || t("Back")}
    </button>
  );
}

export function PageBack(props) {
  return <div className="container page-back"><BackButton {...props} /></div>;
}
