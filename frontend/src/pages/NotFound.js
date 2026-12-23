import React from "react";
import { FiCompass } from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { EmptyState } from "../components/ui";

export default function NotFound({ title = "Page not found", message = "The page you're looking for doesn't exist or has moved." }) {
  return (
    <PublicLayout>
      <div className="container narrow section">
        <EmptyState icon={<FiCompass />} title={title} action={<a className="btn btn-primary" href="#/">See open roles</a>}>
          {message}
        </EmptyState>
      </div>
    </PublicLayout>
  );
}
