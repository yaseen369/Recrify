// Interface language (English or Arabic). Text is written in English in the code and
// looked up in the Arabic dictionary; anything missing falls back to English.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AR from "./i18n-ar";

export const UI_LANGS = [
  { code: "en", label: "English", interview: "en-US" },
  { code: "ar", label: "العربية", interview: "ar-SA" },
];
const LS_UI_LANG = "recrify_ui_lang";

let current = "en";

export function getLang() {
  return current;
}

function interpolate(text, vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])));
}

// Long English texts that have a short key in the code.
const EN = {
  OUTREACH_TEMPLATE: "Subject: {role} opportunity\n\nHello [Candidate Name],\n\nI came across your professional profile and your background looks relevant to our {role} opening in {location}.\n\nWe're looking for experience with {skills}. If you're interested, you can apply here: {link}\n\nBest regards,\nHiring team",
};

// t("Posted {time}", { time }) → translated text with values filled in.
export function t(text, vars) {
  const s = current === "ar" && Object.prototype.hasOwnProperty.call(AR, text) ? AR[text] : (EN[text] || text);
  return interpolate(s, vars);
}

export function hasArabic(text) {
  return /[\u0600-\u06FF]/.test(String(text || ""));
}

export function detectInitialLang() {
  try {
    const saved = window.localStorage.getItem(LS_UI_LANG);
    if (saved === "ar" || saved === "en") return saved;
  } catch {}
  const nav = (typeof navigator !== "undefined" && (navigator.language || "")) || "";
  return /^ar\b/i.test(nav) ? "ar" : "en";
}

export function interviewLangFor(code) {
  return UI_LANGS.find((l) => l.code === code)?.interview || "en-US";
}

function applyToDocument(lang) {
  try {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  } catch {}
}

const I18nContext = createContext({ lang: "en", dir: "ltr", setLang: () => {}, t });

export function I18nProvider({ children, initialLang }) {
  const [lang, setLangState] = useState(() => {
    const l = initialLang || detectInitialLang();
    current = l;
    return l;
  });
  current = lang;

  useEffect(() => { applyToDocument(lang); }, [lang]);

  const setLang = useCallback((next) => {
    const l = next === "ar" ? "ar" : "en";
    current = l;
    try { window.localStorage.setItem(LS_UI_LANG, l); } catch {}
    setLangState(l);
  }, []);

  const value = useMemo(() => ({ lang, dir: lang === "ar" ? "rtl" : "ltr", setLang, t }), [lang, setLang]);
  return React.createElement(I18nContext.Provider, { value }, children);
}

export function useI18n() {
  return useContext(I18nContext);
}

// Dates and relative times in the interface language.
export function locale() {
  return current === "ar" ? "ar-u-nu-latn" : "en-GB";
}
