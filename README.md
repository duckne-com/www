# www.duckne.com

The public website: the landing page, and the legal pages the app and the stores link to.

| URL | File | Linked from |
| --- | --- | --- |
| `/` | `site/index.html` | landing page in Vietnamese; store listings (website) |
| `/en/` | `site/en/index.html` | landing page in English |
| `/privacy-policy` | `site/privacy-policy/index.html` | app Profile and sign-in, Play Console (store listing, Data safety), App Store Connect |
| `/terms` | `site/terms/index.html` | app Profile and sign-in |
| `/account-deletion` | `site/account-deletion/index.html` | app Profile, Play Console (Data safety → account deletion URL) |

The app reads these URLs from `features.legal` in `mobile-shell/config/config-<env>.yaml`.

## Development

You need Node 22 or later (`.nvmrc` says 24). There are no dependencies to install.

```bash
npm run dev      # http://localhost:8090; open pages reload when a file under site/ changes
npm run check    # links, fragments, page metadata, vi/en versions in step
npm run capture  # retake the app screenshots (needs the mobile shell's web build running)
```

- `npm run dev` serves the site the way GitHub Pages does:
  - `/terms` redirects to `/terms/`, which serves `site/terms/index.html`;
  - a missing page gets `site/404.html` with status 404.

  Set `PORT=3000` for another port, or `HOST=0.0.0.0` to open the site from a phone on the same
  network.
- `npm run check` exits 1 on any problem. CI runs it on every push and pull request, and
  nothing is published unless it passes. It catches:
  - a broken link or `#anchor`;
  - a page without `lang`, a title or a canonical URL;
  - a Vietnamese and an English version that no longer have the same number of sections, list
    items or table rows;
  - when `../mobile-shell` sits next to this folder, a legal URL in the app's prod config with no
    page here.

| Path | What |
| --- | --- |
| `site/` | The published site, exactly as served. Edit pages here. |
| `site/assets/site.css` | All styles: landing page (`.lp-*`), legal pages (`.doc`), light and dark, phone layout, print |
| `site/assets/screens/*.webp` | App screenshots on the landing page, made by `npm run capture` |
| `site/assets/fonts/` | Nunito and Fredoka, the app's fonts, served from this site (no Google Fonts request, so nothing to declare in the privacy policy). SIL Open Font License, copies included. |
| `scripts/capture.mjs` | Screenshots of the shell in headless Chrome, with seeded learning state |
| `scripts/dev.mjs`, `scripts/check.mjs` | The dev server and the checks; `scripts/site.mjs` maps a URL to a file as Pages does |
| `.github/workflows/pages.yml` | CI: `npm run check`, then publish `site/` to Pages from `main` |

Links inside the site start at the root (`/terms`, `/assets/site.css`): `check` refuses relative
ones.

## Landing page

`site/index.html` (Vietnamese) and `site/en/index.html` (English) hold the same sections: hero,
features, for parents, FAQ, download. Change both together; `<link rel="alternate" hreflang>`
ties them for search engines.

- **Screenshots:** start the shell's web build in mock mode, then capture:

  ```bash
  npm --prefix ../mobile-shell run web -- --port 8082
  npm run capture
  ```

  `scripts/capture.mjs` seeds a learner two weeks in (grade 6, a 12-day streak, courses in
  progress, bookmarks) into the shell's local storage, then saves home, course, shop and
  profile at 390 × 844 (2×) as WebP. Change `learningState()` or `SHOTS` there for other
  screens. The phone frames, chips and mascot around them are CSS.
- **Store buttons:** the "Sắp có trên Google Play / App Store" buttons are plain labels
  (`.store.is-soon`). When the listing is live, make each a link
  (`<a class="store" href="https://play.google.com/store/apps/details?id=com.duckne.mobile">`),
  or swap in the official badge images from Google and Apple, keeping their brand rules.
  Update the FAQ answer about devices at the same time.
- **Claims:** every promise on the page (free, no third-party ads, no account needed, delete any
  time) must stay true for the build in the store and match the privacy policy.

## Why plain HTML

A one-page landing site and three pages of text do not need React. Plain HTML has three
advantages here:

- **No build and no dependencies.** You edit a file and push it; nothing goes out of date.
- **The text is in the HTML.** Play's policy review, Apple's review and search engines read
  it without running JavaScript. A React single-page app would render the text in the browser,
  and on GitHub Pages a deep link such as `/privacy-policy` would return 404 without workarounds.
- **One URL per page with both languages.** Vietnamese first and English below, with `#vi` /
  `#en` anchors, so the single URL given to the stores works for every reviewer.

If the site grows into a real marketing site (store badges, course pages, a blog), use a static
site generator that still writes HTML files, such as Astro (it can use React components where
needed) or Next.js with `output: 'export'`. Keep the same URLs.

## Editing

- Edit the Vietnamese and English versions together: same sections, same facts.
- When the meaning changes, update the effective date at the top of each version. For important
  changes, also tell users in the app.
- The privacy policy must match:
  - the Play Console Data safety form;
  - the App Store privacy labels;
  - what the monolith really stores. Retention values come from
    `services/monolith_elearning/config/application.yaml` (`guestCleanup`, `eventRetention`)
    and `internal/usage` (400 days of active days).
- Run `npm run check` before pushing.

## Before publishing

- [ ] **Account deletion must really delete everything the page lists.** Today `DeleteUser`
      (`internal/auth/service.go`) removes `learning_events` and the `users` row, but not
      `analytics.user_active_days`, which has no foreign key to `users`. Add
      `DELETE FROM analytics.user_active_days WHERE user_id = $1` to that transaction, so the
      pages are true.
- [ ] Add the operator's legal name (company or individual) and a postal address under
      "Contact" in the privacy policy. Google Play shows the developer's address for apps
      with a paid developer account; keep the two the same.
- [ ] Confirm where the servers are, and add it to "Sharing" if you want to state the country
      (Vietnam's personal data law asks for disclosure of transfers abroad; Cloudflare is
      global).
- [ ] Have the texts read by someone who knows Vietnamese personal data law (Decree 13/2023 and
      the Personal Data Protection Law, in force from 1 January 2026). These pages are a
      starting point, not legal advice.

## Hosting on GitHub Pages

This folder is its own git repository, and GitHub Pages serves only GitHub repositories.

1. Create an empty public repository on GitHub, for example `duckne/www`. GitHub Pages on a
   private repository needs a paid plan.
2. Push this folder to it:

   ```bash
   git remote add origin git@github.com:duckne/www.git
   git push -u origin develop:main
   ```

   The workflow publishes `main` (Pages only deploys from the default branch). Work on
   `develop` and push it to `main` when it is ready. Alternatively, rename the branch with
   `git branch -M main`.

3. In the GitHub repository go to **Settings → Pages → Build and deployment → Source:
   GitHub Actions**. The workflow `.github/workflows/pages.yml` publishes on every push to
   `main`, after `npm run check` passes.
4. **Settings → Pages → Custom domain:** `www.duckne.com` (`site/CNAME` sets it too).
   Turn on **Enforce HTTPS** once the certificate is issued.
5. DNS at the provider for duckne.com:

   | Name | Type | Value |
   | --- | --- | --- |
   | `www` | CNAME | `duckne.github.io` (`<owner>.github.io`, the owner of the repository) |

   If duckne.com is on Cloudflare, set this record to **DNS only** (grey cloud) until GitHub
   has issued the certificate. Proxying it later is fine with SSL mode "Full".
6. Verify the domain under the GitHub organization's **Settings → Pages → Verified domains**,
   so no other GitHub account can take `www.duckne.com`.
7. Check every page loads over HTTPS without a sign-in:

   ```bash
   for p in / /privacy-policy /terms /account-deletion; do curl -s -o /dev/null -w "%{http_code} $p\n" https://www.duckne.com$p; done
   ```

   Each should print 200 (a 301 to the trailing-slash form is also fine).
