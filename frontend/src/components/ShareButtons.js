import React from "react";
import { FaLinkedin, FaWhatsapp } from "react-icons/fa";
import { CopyButton } from "./ui";
import { t } from "../lib/i18n";

// Share a role on LinkedIn or WhatsApp, or copy its link.
export function shareText(jobTitle, companyName) {
  return t("{company} is hiring: {title}. Apply on Recrify:", { company: companyName, title: jobTitle });
}

export default function ShareButtons({ url, jobTitle, companyName, size = "sm", className = "" }) {
  const text = shareText(jobTitle, companyName);
  const linkedin = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
  const btn = `btn btn-${size === "lg" ? "secondary" : "ghost"} btn-${size}`;
  return (
    <div className={`share-buttons ${className}`}>
      <a className={btn} href={linkedin} target="_blank" rel="noreferrer noopener"><FaLinkedin aria-hidden="true" /> {t("LinkedIn")}</a>
      <a className={btn} href={whatsapp} target="_blank" rel="noreferrer noopener"><FaWhatsapp aria-hidden="true" /> {t("WhatsApp")}</a>
      <CopyButton text={url} label={t("Copy link")} className={btn} />
    </div>
  );
}
