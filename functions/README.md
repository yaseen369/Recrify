# Pages Functions

`j/[slug]/[job].js` serves `/j/<company>/<role>`: a small page whose meta tags carry the role's title and
company, so LinkedIn, WhatsApp, X and Slack show a proper preview. People are sent straight on to the role page.
It reads the role from the API in `API_BASE` (or `REACT_APP_API_BASE`), falling back to the Railway address.
Cloudflare Pages runs it automatically because this folder sits at the repository root.
