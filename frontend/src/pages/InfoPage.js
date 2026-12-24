import React from "react";
import { PublicLayout } from "../components/SiteLayout";
import { pageContent, lastUpdated } from "../lib/content";
import { t } from "../lib/i18n";
import NotFound from "./NotFound";

// Help, FAQ, Privacy, Terms and About. The text lives in lib/content.js, in English and Arabic.
export default function InfoPage({ name }) {
  const page = pageContent(name);
  if (!page) return <NotFound />;
  const dated = name === "privacy" || name === "terms";
  return (
    <PublicLayout back="/">
      <article className="container narrow section info-page prose">
        <header className="apply-head">
          <h1>{page.title}</h1>
          {page.intro && <p className="muted">{page.intro}</p>}
          {dated && <p className="small muted">{t("Last updated {date}", { date: lastUpdated() })}</p>}
        </header>
        {page.items && (
          <div className="faq-list">
            {page.items.map((item) => (
              <details key={item.q} className="card faq-item">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        )}
        {(page.sections || []).map((s, i) => (
          s.id
            ? <h2 key={i} className="info-group">{s.h}</h2>
            : (
              <section key={i} className="info-section">
                <h3>{s.h}</h3>
                {(s.p || []).map((para, j) => <p key={j}>{para}</p>)}
                {s.list && <ul>{s.list.map((li, j) => <li key={j}>{li}</li>)}</ul>}
                {s.link && <p><a className="link" href={s.link.href} target="_blank" rel="noopener noreferrer">{s.link.label}</a></p>}
              </section>
            )
        ))}
        <div className="info-next card">
          <strong>{t("Need something else?")}</strong>
          <div className="link-row">
            {name !== "help" && <a className="link" href="#/help">{t("Help")}</a>}
            {name !== "faq" && <a className="link" href="#/faq">{t("FAQ")}</a>}
            <a className="link" href="#/contact">{t("Contact us")}</a>
          </div>
        </div>
      </article>
    </PublicLayout>
  );
}
