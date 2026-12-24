// Backend address. Set REACT_APP_API_BASE at build time for the live site
// (e.g. https://your-backend.example.com). Defaults to the local backend.
export const API_BASE = (process.env.REACT_APP_API_BASE || "http://127.0.0.1:8000").trim().replace(/\/+$/, "");
export const WS_URL = process.env.REACT_APP_WS_URL || `${API_BASE.replace(/^http/, "ws")}/ws/interview`;

export const LS_JOBS_KEY = "ai_hiring_jobs_v2";
export const LS_APPS_KEY = "ai_hiring_applications_v2";
export const LS_SOURCED_KEY = "ai_hiring_sourced_candidates_v1";

export const LANGUAGES = [
  { value: "en-US", label: "English" },
  { value: "ar-SA", label: "العربية (Arabic)" },
  { value: "tr-TR", label: "Türkçe (Turkish)" },
  { value: "fr-FR", label: "Français (French)" },
];

export function languageLabel(value) {
  return LANGUAGES.find((l) => l.value === value)?.label || value || "English";
}
