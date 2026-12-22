# Bug Hunt Ledger

Security findings are listed without detail because this repository is public.
An earlier light round (2026-12-03) left no ledger; its fixes are in the git log.

## Risk map
| rank | unit | why (coverage / churn / complexity / boundary) | categories |
|---|---|---|---|
| 1 | `src/app/admin/**`, `src/lib/auth.ts`, `src/app/api/session` | auth boundary | SEC |
| 2 | `src/lib/content-admin.ts`, `uploads.ts`, admin forms | Firestore + Storage writes, partial failure | ERR, STATE |
| 3 | `src/lib/slug.ts`, `content.ts`, `services.ts` | public URLs, cache, collisions | STATE, ERR |
| 4 | `src/lib/article-approval.ts`, `publish-schedule.ts`, `article-status.ts` | time zones, transactions | CONC, BND |
| 5 | `src/lib/schema.ts`, `sitemap.ts`, `metadata.ts` | structured data, SEO | CONTRACT |
| 6 | `src/lib/markdown-media.ts`, `ContentDetail.tsx`, `next.config.ts` CSP | rendering of stored content | SEC, CONTRACT |
| 7 | `AnalyticsConsent.tsx`, `contact-beacon.ts`, `contact-stats.ts`, `/api/olcum` | consent, public endpoint | STATE, SEC |
| 8 | 404 pages, redirects, `belirtiler`, `service-links.ts` | site-specific | CONTRACT |
| 9 | `scripts/` | writes to production by hand | ERR |

## Findings
| id | file | cat | sev | defect -> wrong result | status | test |
|---|---|---|---|---|---|---|
| BH-01 | `src/app/admin/**/page.tsx` | SEC | high | session check repeated in every admin page (detail only in the private report) | fixed | `bughunt-r1` |
| BH-02 | `src/components/admin/*Form.tsx`, `ApprovalActions.tsx` | ERR | medium | a failed server action request (offline, new deployment) hit the error boundary -> the typed article was lost | fixed | `bughunt-r1` |
| BH-03 | `src/app/admin/hizmetler`, `videolar` | STATE | medium | edit form and lists read the public cache -> saving could overwrite newer service text | fixed | `bughunt-r1` |
| BH-04 | `src/lib/uploads.ts` deleteImage | ERR | low | `bucket()` threw outside the try -> "failed" message although the document was deleted | fixed | `bughunt-r1` |
| BH-05 | `src/lib/content-admin.ts` | STATE | medium | image removed although another document (a revision) still uses it -> broken cover image | fixed | `bughunt-r1` |
| BH-06 | `src/lib/content.ts` resolveServiceParam | ERR | medium | failed read with a cold cache fell back to the static list -> live service page answered 404 and the 404 was cached | fixed | `bughunt-r2` |
| BH-07 | `src/lib/content-admin.ts` deleteContent, `slug.ts` | STATE | medium | deleting an article renumbered same-title articles (`x-2` -> `x`) -> indexed URL 404 or other content | fixed | `bughunt-r2` |
| BH-08 | `src/data/service-links.ts` | STATE | medium | article pages kept linking to service pages deleted in the panel -> internal 404 links | fixed | `bughunt-r2` |
| BH-09 | `schema.ts`, `sitemap.ts`, article metadata | CONTRACT | low | every approved article had `dateModified` / `lastmod` (approval) before `datePublished` (slot) | fixed | `bughunt-r2` |
| BH-10 | `next.config.ts` CSP | CONTRACT | low | `storage.googleapis.com` accepted by the Markdown renderer but blocked by the CSP -> broken image | fixed | `bughunt-r3` |
| BH-11 | `src/lib/markdown-media.ts` sitePath | BND | low | own-site URL with `//` in the path became a link to another host | fixed | `bughunt-r3` |
| BH-12 | `src/app/not-found.tsx` | CONTRACT | medium | "Çerez tercihleri" button did nothing on the root 404 page; phone/WhatsApp clicks there were not counted | fixed | `bughunt-r3`, e2e |
| BH-13 | `src/components/AnalyticsConsent.tsx` | CONC | low | consent given in another tab: GTM started before the consent update | fixed | e2e |
| BH-14 | `src/lib/validation.ts` requiredText | BND | low | CRLF counted as two characters -> text allowed by the form was rejected by the server | fixed | `bughunt-r3` |
| BH-15 | `src/lib/markdown-media.ts` citations | BND | low | `<https://...>` in a citation linked to an address ending in `>` | fixed | `bughunt-r3` |
| BH-16 | `src/lib/text.ts` | BND | low | "2023. ..." at a line start lost the year in descriptions | fixed | `bughunt-r3` |
| BH-17 | `ArticlePreview.tsx` | CONTRACT | low | approval preview dropped `tel:` / `whatsapp:` links that the public page shows | fixed | `bughunt-r3` |
| BH-18 | `src/lib/slug.ts` isValidSlug | BND | low | a stored full-length slug with a collision number was ignored, so the BH-07 freeze did not hold for it | fixed | `bughunt-r4` |
| BH-19 | `src/lib/article-approval.ts` rejectArticle | BND | low | CRLF counted twice -> end of a long rejection note silently cut (same class as BH-14) | fixed | `bughunt-r4` |
| BH-20 | `src/lib/schema.ts` lastReviewed (articles, services) | BND | low | UTC day instead of the Istanbul day for changes made between 00:00 and 03:00 | fixed | `bughunt-r5` |
| BH-21 | `src/lib/schema.ts` citation | CONTRACT | low | structured data kept list numbers and Markdown marks that the page removes | fixed | `bughunt-r5` |
| BH-22 | `src/lib/markdown-media.ts` | BND | medium | the BH-15 fix cut old DOIs that contain `<` and `>` (`...85:1<1::AID-CNCR1>3.0.CO;2-X`), so the link was wrong | fixed | `bughunt-r6` |
| BH-23 | `src/lib/markdown-media.ts` citations | BND | low | emphasis marks, curly quotes or an ellipsis around an address became part of the link | fixed | `bughunt-r6` |
| BH-24 | `firebase-admin.ts`, `next.config.ts`, `scripts/*.mjs` | BND | low | blank values copied from `env-example.txt` blocked the documented fallback | fixed | `bughunt-r6` |
| BH-25 | `contact-stats-server.ts`, `public-paths.ts` | RES | medium | the contact counter stored any page name and campaign id it was sent, so the daily document could grow without limit | fixed | `bughunt-r6` |
| BH-26 | `src/app/api/olcum/route.ts` | RES | low | oversized bodies were read completely before being refused | fixed | `bughunt-r6` |
| BH-27 | `AnalyticsConsent.tsx` | STATE | medium | the cookie dialog stayed open over the policy page after following its own link | fixed | `e2e/site.spec.ts` |
| BH-28 | `src/lib/uploads.ts` | ERR | low | photos above 40 megapixels were reported as unreadable instead of too large | fixed | `bughunt-r6` |
| BH-29 | `ApprovalActions.tsx` | STATE | low | the typed review note was erased when rejecting failed | fixed | browser check against the fake backend |
| BH-30 | `ApprovalActions.tsx`, `UnscheduleForm.tsx` | STATE | low | the result message (with the publication date) was never visible, because the handled article leaves the list at once | fixed | `bughunt-r6`, browser check |
| BH-31 | `src/lib/auth.ts`, `src/app/admin/actions.ts`, `guard-action.ts` | ERR | medium | when the session ended or could not be verified during a save, the redirect to the login page threw the typed text away; now the form stays and says what to do | fixed | `bughunt-r7`, browser check |
| BH-32 | `src/lib/content-admin.ts` | STATE | low | the BH-07 freeze could itself free a base slug and move a further article | fixed | `bughunt-r2` |
| BH-33 | `src/lib/content-admin.ts` | STATE | low | the BH-05 check missed old documents that keep the address in `image` | fixed | `bughunt-r1` |
| BH-34 | `src/app/admin/not-found.tsx` | STATE | low | since BH-12 a missing record in the panel showed the public 404 page with cookie consent and analytics | fixed | `bughunt-r7`, browser check |
| BH-35 | `hizmetler`, `makaleler`, `videolar` list pages | STATE | medium | the lists were written into a hidden element, so without JavaScript (or while it had not run) visitors only saw "İçerik hazırlanıyor…" | fixed | `e2e/site.spec.ts` |
| BH-36 | `src/lib/content-admin.ts` | STATE | medium | since BH-33, replacing the image of a document with the old `image` field never deleted the old file: the document counted as its own second user | fixed | `bughunt-r10` |
| BH-37 | `src/components/AnalyticsConsent.tsx` | STATE | low | after BH-27, a cookie choice on the policy page jumped to the footer | fixed | `e2e/site.spec.ts` |
| BH-38 | `src/lib/markdown-media.ts` | BND | low | since BH-22, HTML directly after a citation address became part of the link | fixed | `bughunt-r10` |
| BH-39 | `src/lib/markdown-media.ts` | BND | low | BH-23 handled `*` but not `_` around an address | fixed | `bughunt-r10` |
| BH-40 | `ApprovalActions.tsx`, `UnscheduleForm.tsx` | STATE | low | the success message of the previous article stayed next to a failed call | fixed | `bughunt-r10` |
| BH-41 | `MotionObserver.tsx`, fixed bars | STATE | medium | printing or saving a page as PDF left every section blank that had not been scrolled into view, and repeated the contact bar on each sheet | fixed | `e2e/site.spec.ts` |
| BH-42 | `Header.module.css` | CONTRACT | medium | the menu button was invisible in high contrast mode | fixed | `e2e/site.spec.ts` |
| BH-43 | `ContentDetail.module.css`, `ArticlePreview.module.css` | BND | low | on phones, wide tables broke words into letters instead of scrolling | fixed | `e2e/site.spec.ts`, `bughunt-r12` |
| BH-44 | `Header.tsx` | STATE | low | the open mobile menu stayed over the page after Back between two sections of a page | fixed | `e2e/site.spec.ts` |
| BH-45 | `MotionObserver.tsx` | BND | medium | a section more than about ten screens tall (for example a long source list on a phone) was never revealed | fixed | `e2e/site.spec.ts` |
| BH-46 | `Footer.tsx` | STATE | low | the footer year was fixed when the server started | fixed | `bughunt-r12` |
| BH-47 | `VideoFields.tsx` | CONTRACT | low | the browser refused YouTube addresses without `https://`, which the server accepts | fixed | `bughunt-r12` |
| BH-48 | `ContentDetail.module.css` | BND | low | a very long word in a related article title was cut off at 320 px | fixed | `bughunt-r12` |
| BH-49 | `src/app/admin/layout.module.css` | STATE | medium | the result message added for BH-30 was off screen after approving any article but the first | fixed | `bughunt-r13`, browser check |
| BH-50 | `olcum.module.css` | BND | low | on phones the first column of the measurement tables was one letter wide | fixed | `bughunt-r13`, browser check |
| BH-51 | `AdminContentList.module.css`, `ArticlePreview.module.css` | BND | low | one long address in a text pushed the buttons of every row off the screen | fixed | `bughunt-r13`, browser check |
| BH-52 | `src/lib/content-admin.ts` | ERR | low | a chosen empty image file was ignored and the save reported success | fixed | `bughunt-r13`, browser check |
| BH-53 | `AnalyticsConsent.tsx` | STATE | medium | on the 404 page of a missing article, service or symptom the consent defaults and the saved choice never reached the data layer before GTM | fixed | `e2e/site.spec.ts` |
| BH-54 | `ContactClickTracker.tsx` | CONTRACT | low | opening WhatsApp with the middle mouse button was not counted | fixed | `e2e/site.spec.ts` |
| BH-55 | `src/app/not-found.tsx` | STATE | low | the footer year of the root 404 page stayed at the build year | fixed | build output (page now refreshes every 5 minutes) |
| BH-56 | `onay.module.css`, `ArticlePreview.module.css` | BND | medium | since BH-43 and BH-49, a pending article with a table or a long code line made the approval card wider than the screen, with the rest out of reach | fixed | `bughunt-r13`, browser check |
| BH-57 | `AnalyticsConsent.tsx` | STATE | low | the open cookie dialog stayed over the previous page after Back, and the choice then jumped to the footer | fixed | `e2e/site.spec.ts` |
| BH-58 | `src/lib/validation.ts` | ERR | low | an empty image file was refused with the "5 MB" message | fixed | `uploads.test.ts` |
| BH-59 | `DeleteContentForm.tsx`, `SubmitButton.tsx` | CONC | high | on a slow connection, pressing "Sil" before the page was ready deleted the record without asking | fixed | `bughunt-r15`, browser check |
| BH-60 | `AdminActionForm.tsx`, `SubmitButton.tsx` | CONC | medium | saving before the page was ready reloaded it and lost the typed text | fixed | `bughunt-r15`, browser check |
| BH-61 | `ApprovalActions.tsx`, `SubmitButton.tsx` | CONC | low | a double press on "Onayla" before the page was ready hid the publication date | fixed | `bughunt-r15`, browser check |
| BH-62 | `AnalyticsConsent.tsx` | STATE | medium | the menu could be opened behind the cookie dialog, after which the dialog did not respond | fixed | `e2e/site.spec.ts` |
| BH-63 | `Header.tsx` | STATE | low | "SIBO Nedir?" did nothing when the address already pointed to that section | fixed | `e2e/site.spec.ts` |
| BH-64 | `button.module.css` | BND | low | with enlarged text the phone button ran off a phone screen | fixed | `e2e/site.spec.ts` |
| BH-65 | `src/app/api/session/route.ts`, `src/lib/read-limited.ts` | RES | medium | the request body had no size limit (same class as BH-26) | fixed | `session-route.test.ts` |
| BH-66 | `src/app/(site)/belirtiler/[id]` | RES | medium | each unknown symptom address was rendered and kept as a page of its own; they now share the general 404 page | fixed | `e2e/site.spec.ts` |
| BH-67 | `AdminActionForm.tsx`, `src/lib/use-ready.ts` | CONC | high | text typed into an edit form before the page was ready was replaced by the stored text and the save still reported success (rest of BH-60) | fixed | `bughunt-r16`, browser check |
| BH-68 | `LoginForm.tsx` | CONC | medium | an email and password filled in before the page was ready were sent empty or cleared | fixed | `bughunt-r16`, browser check |
| BH-69 | `next.config.ts` images | RES | low | video thumbnails were optimized and kept again for every extra query string; disk use had no fixed limit | fixed | `bughunt-r16` |
| BH-70 | `globals.css`, `ContactSection`, `iletisim` | BND | low | with text at 200% the phone number and long words still ran off a phone screen (rest of BH-64) | fixed | `e2e/site.spec.ts` BH-64 |
| BH-71 | `scripts/migrate-image-fields.mjs` | CONTRACT | low | moving the image field gave every article a new change and review date | fixed | `bughunt-r17` |
| BH-72 | `src/app/(site)/page.tsx` | CONTRACT | low | the home page was the only page whose share image had no declared size | fixed | `bughunt-r17` |
| BH-73 | `src/lib/content-admin.ts` | ERR | medium | when Firestore applied an edit but its answer was lost, the newly uploaded image was deleted and the save reported success | fixed | `lost-answer` |
| BH-74 | `src/lib/content-admin.ts` | ERR | medium | same for a new record: reported as failed, image deleted, and saving again made a second article | fixed | `lost-answer` |
| BH-75 | `article-approval.ts`, `content-admin.ts` | ERR | low | same for approve, reject, unschedule (success shown as an error) and delete (image left behind) | fixed | `lost-answer` |
| BH-76 | `article-approval.ts`, `ApprovalActions.tsx` | CONC | medium | "Onayla" scheduled a text that was edited after the approval page had been opened; it now asks for a new look | fixed | `lost-answer`, browser check |
| BH-77 | `ApprovalActions.tsx` | STATE | low | an old approve error hid the message of a later reject | fixed | browser check |
| BH-78 | `AdminActionForm.tsx` | STATE | medium | side effect of BH-67: Back no longer restored the text typed into a form | fixed | `bughunt-r16`, browser check |
| BH-79 | `article-approval.ts` | CONC | low | side effect of BH-75: of two rejects at the same moment, one could lose its note and still report success | fixed | `lost-answer` |
| BH-80 | `AdminActionForm.tsx`, `content-admin.ts` | ERR | low | saving again after the connection dropped creates a second article | accepted: the round 18 fix could lose text (BH-83, BH-84) and was removed; the duplicate is visible in the list and can be deleted | `lost-answer` |
| BH-81 | `content-admin.ts`, edit forms | CONC | medium | with one record open twice, the later save silently put back the text the earlier one had changed | fixed | `lost-answer`, browser check |
| BH-82 | `article-approval.ts`, `ApprovalActions.tsx` | CONC | low | same as BH-76 for "Reddet" | fixed | `lost-answer` |
| BH-83 | `content-admin.ts` | ERR | medium | side effect of BH-80: a refused second save of a new record was reported as success | fixed (BH-80 fix removed) | `lost-answer`, browser check |
| BH-84 | `content-admin.ts` | CONC | medium | side effect of BH-80: saving a new record again overwrote a later edit of it, and the first image stayed behind | fixed (BH-80 fix removed) | `lost-answer`, browser check |
| BH-85 | edit forms, `AdminActionForm.tsx` | STATE | medium | after Back the browser refilled old typed text and the check of BH-81 did not notice another change | fixed: edit forms show the stored text after Back | `bughunt-r19`, browser check |
| BH-86 | `content-admin.ts` | CONTRACT | low | the check of BH-81 refused unchanged texts stored without sources or with other line breaks | fixed | `lost-answer` |
| BH-87 | `content-admin.ts` | CONTRACT | low | the message of BH-81 blamed somebody else for the user's own unanswered save | fixed (wording) | `lost-answer` |
| R-01 | `/makaleler/%E0%A4%A` | BND | - | malformed percent-encoding returns 500 | rejected (raised inside the framework before app code) | - |
| R-02 | public lists during a Firestore outage | STATE | - | empty or error page cached | rejected (the data cache keeps serving the last value; checked on a production build) | - |
| R-03 | `text.ts`, `markdown-media.ts` regexes | PERF | - | quadratic time on hostile input | rejected (under 0.5 s for 20 KB; only admin content) | - |
| R-04 | `publish-schedule.ts` | BND | - | taken or past slot | rejected (3000 random runs, always 10:00 on a free future day) | - |
| R-05 | `uploads.ts` | BND | - | wrong type, corrupt, rotated, huge or oddly named image | rejected (10 real files: rotated, resized or refused with a clear message) | - |
| R-06 | admin panel on a production build | CONTRACT | - | approve, schedule, reject, unschedule, create, edit, delete, logout | rejected (full walkthrough against a fake Firestore behaves as specified) | - |
| R-07 | `scripts/seed-content.mjs` --force | STATE | - | new title on a document without `slug` would move its URL | rejected (`seed/content.json` is empty; note for the owner) | - |
| R-08 | `belirtiler.json`, `hizmetler.json`, `site.json` | CONTRACT | - | broken internal links or citation numbers | rejected (all resolve) | - |
| R-09 | whole public site | CONTRACT | - | a fix from rounds 1-4 changed SEO output | rejected (`main` and branch builds crawled with the same data: titles, URLs, canonicals, headings and text are identical; only corrected modification dates differ) | - |
| R-10 | `MotionObserver.tsx` | STATE | - | an element taller than the screen never reaches the reveal threshold | rejected (no `data-reveal` element is tall enough) | - |
| R-11 | public pages | CONTRACT | - | broken in-page anchors, duplicate ids, invalid JSON-LD | rejected (crawl found none) | - |
| R-12 | `src/data/sister-sites.ts` sisterSiteFor | BND | - | upper-case "SIBO" not matched (reported by a sister site) | rejected here (the function is not used in this repo) | - |
| R-13 | admin panel, two tabs | CONC | - | same article approved twice, edited after deletion, double click on save, page load during an outage | rejected (one result each, clear messages, nothing lost) | - |
| R-14 | `src/lib/slug.ts` | BND | - | BH-18 changes how a stored 81-84 character slug ending in a number is read | accepted (such a slug is only written by the BH-07 freeze) | - |
| R-15 | slugs, Markdown, citations, excerpts, forms, dates, links | BND | - | property tests: 1500 random article sets with deletes and edits, 6000 random texts through page, preview, JSON-LD and parsers | rejected (no URL moved, no unsafe link or script, one `h1`, valid JSON-LD, unique ids) | - |
| R-16 | article pages around `publishAt` | STATE | - | page, list, related links, sitemap and id redirect on a production build with a short cache time | rejected (hidden before, visible right after; an address opened before publication answers 404 once more, then 200) | - |
| R-17 | public pages at 320 px and 1280 px | CONTRACT | - | axe audit, keyboard order in menu and cookie dialog, focus return, horizontal overflow | rejected (only the small gold section labels on the home page are slightly under the contrast target, 4.08 instead of 4.5: design choice, noted for the owner) | - |
| R-18 | 404 of a missing article, service or symptom | CONTRACT | - | empty without JavaScript | rejected (framework renders `notFound()` of a dynamic page in the browser; status and `noindex` are correct) | - |
| R-19 | list pages and sitemap during an outage | ERR | - | production build with a short cache time, backend stopped for several cache periods | rejected (last good content served in milliseconds, recovers by itself) | - |
| R-20 | `src/lib/publish-schedule.ts` | BND | - | 20,000 random moments around Istanbul midnight, 2015-2039, two server time zones | rejected (always 10:00 on the first free day) | - |
| R-21 | rest of `src/lib`, `src/app/api`, `src/proxy.ts` | CONTRACT | - | mutation run and reading of every surviving line | rejected (no defect; login, sign-out, counter origin check and upload had no unit tests and are now pinned in `session-route.test.ts`) | - |
| R-22 | article list cache | PERF | - | 1500 articles (about four years at one per day) | rejected (1.2 MB of the 2 MB entry limit, pages answer well under a second) | - |
| R-23 | `next.config.ts` redirects | CONTRACT | - | an old address on `www` takes two permanent redirects | accepted (it ends at the right page; only when the host does not redirect `www` itself) | - |
| R-24 | metadata, robots, sitemap, JSON-LD, CSP, cache headers | CONTRACT | - | production build over HTTP and in Chromium | rejected (no defect; real Google tags could not be loaded offline) | - |
| R-25 | `src/lib/content.ts` services | ERR | - | when the first read after a service edit fails, the built-in service texts show for up to about 5 minutes | accepted (documented fallback that keeps the service pages up; corrects itself) | - |
| R-26 | public pages after every admin change | STATE | - | create, edit, image, delete, approve, reject, unschedule through the panel, checked at once on list, detail, sitemap, related links and an open tab | rejected (always current) | - |
| R-27 | root 404 page | CONTRACT | - | 404 pages carry the title of the home page | question for the owner (page titles are out of scope; not indexed) | - |
| R-28 | `/videolar` without videos | CONTRACT | - | left out of the sitemap but still indexable | question for the owner | - |

## Eliminated bug classes
| pattern | instances fixed | guard |
|---|---|---|
| session check repeated in every admin page | 12 | BH-01 test enumerates every `admin/**/page.tsx` |
| `useActionState` on an unguarded server action | 5 | `guardAction` |
| admin read through `unstable_cache` | 3 | - |
| stored content decides which internal page exists, link is hard-coded | 1 (`service-links`; home cards already checked) | BH-08 test |
| modification date taken from `updatedAt` alone | 3 | `effectiveModifiedAt` |
| two lists of allowed hosts drifting apart | 1 | BH-10 test compares them |
| calendar day taken from a UTC timestamp | 2 | no other `slice(0, 10)` on a timestamp is left |
| request data used as Firestore field names | 2 (page, campaign) | `isPublicPath()`, campaign limit |
| `process.env.X ?? fallback` with blank values | 5 | grep |

## Yield
| round | units | findings | confirmed | rejected | critical |
|---|---|---|---|---|---|
| 1 | admin auth x SEC, admin writes x ERR/STATE | 6 | 5 | 1 | 1 |
| 2 | slugs, services, cache, SEO dates x STATE/ERR | 5 | 4 | 1 | 0 |
| 3 | rendering, consent, 404, validation x BND/CONTRACT | 10 | 8 | 2 | 0 |
| 4 | admin e2e, API routes, uploads, scripts, static data, review of rounds 1-3 x BND/STATE/CONTRACT | 6 | 2 | 4 | 0 |
| 5 | belirtiler, metadata, JSON-LD, motion, contact links, full crawl against `main` x CONTRACT/BND | 5 | 2 | 3 | 0 |
| 6 | fixes found in the sister sites, checked here x all | 10 | 9 | 1 | 0 |
| 7 | fresh review of the whole diff, admin panel under failure (two tabs, no session, backend down) x STATE/ERR/CONC | 6 | 4 | 2 | 0 |
| 8 | parsers and slugs with random input, cache timing around `publishAt` x BND/STATE | 2 | 0 | 2 | 0 |
| 9 | public pages: axe, keyboard, 320 px, no JavaScript x CONTRACT/STATE | 3 | 1 | 2 | 0 |
| 10 | fresh review of rounds 6-9, mutation run on 8 `src/lib` files (its two relevant gaps, long-title slugs and unknown service paths, are now pinned) x STATE/BND | 5 | 5 | 0 | 0 |
| 11 | outage behaviour of list pages, schedule dates, mutation run on the remaining files x ERR/BND/CONTRACT | 3 | 0 | 3 | 0 |
| 12 | blind review of client components, CSS, data files and the smaller admin forms; list size x STATE/BND/CONTRACT/PERF | 9 | 8 | 1 | 0 |
| 13 | two blind reviews: admin panel in the browser; SEO output, CSP, consent, headers x STATE/BND/ERR/CONTRACT | 9 | 7 | 2 | 0 |
| 14 | fresh review of rounds 10-13 in the browser x STATE/BND/ERR | 3 | 3 | 0 | 0 |
| 15 | two blind reviews: slow connections and pages not ready yet; unusual requests and freshness after admin changes x CONC/STATE/RES/BND | 10 | 8 | 2 | 1 |
| 16 | review of the round 14-15 fixes; the same classes elsewhere (controls used before the page is ready, unbounded work) x CONC/RES/BND | 4 | 4 | 0 | 1 |
| 17 | two blind reviews: two admins at once and half-finished writes; static data, structured data, links and scripts x CONC/ERR/CONTRACT | 10 | 7 | 2 | 0 |
| 18 | review of the round 16-17 fixes; the same classes elsewhere (lost answers, acting on something not shown) x STATE/CONC/ERR | 5 | 5 | 0 | 0 |
| 19 | review of the round 18 fixes x STATE/CONC/ERR (a second review, deploying over the running version and the real Firestore client, was cut off and gave no result) | 6 | 6 | 0 | 0 |

Rounds 11-19 went past the original limit of 10 on request. Final state: 86 fixed, BH-80 accepted, R-01 to R-28 rejected, accepted or passed to the owner.
