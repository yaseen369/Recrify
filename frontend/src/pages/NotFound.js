import React from "react";
import { FiCompass } from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { EmptyState } from "../components/ui";
import { careersPath } from "../lib/router";
import { t } from "../lib/i18n";

export default function NotFound({ title, message, company }) {
  const href = company ? `#${careersPath(company.slug)}` : "#/";
  return (
    <PublicLayout company={company} variant={company ? "careers" : "product"} back={company ? `/c/${encodeURIComponent(company.slug)}` : "/"}>
      <div className="container narrow section">
        <EmptyState
          icon={<FiCompass />}
          title={title || t("Page not found")}
          action={<a className="btn btn-primary" href={href}>{company ? t("See open roles") : t("Go to the home page")}</a>}
        >
          {message || t("The page you're looking for doesn't exist or has moved.")}
        </EmptyState>
      </div>
    </PublicLayout>
  );
}
