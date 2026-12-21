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
| BH-01 | `src/app/admin/**/page.tsx` | SEC | high | session check missing in the admin pages themselves (detail in the private report) | fixed | `bughunt-r1` |
| BH-02 | `src/components/admin/*Form.tsx`, `ApprovalActions.tsx` | ERR | medium | a failed server action request (offline, new deployment) hit the error boundary -> the typed article was lost | fixed | `bughunt-r1` |
| BH-03 | `src/app/admin/hizmetler`, `videolar` | STATE | medium | edit form and lists read the public cache -> saving could overwrite newer service text | fixed | `bughunt-r1` |
| BH-04 | `src/lib/uploads.ts` deleteImage | ERR | low | `bucket()` threw outside the try -> "failed" message although the document was deleted | fixed | `bughunt-r1` |
| BH-05 | `src/lib/content-admin.ts` | STATE | medium | image removed although another document (a revision) still uses it -> broken cover image | fixed | `bughunt-r1` |
| R-01 | `/makaleler/%E0%A4%A` | BND | - | malformed percent-encoding returns 500 | rejected (raised inside the framework before app code) | - |

## Eliminated bug classes
| pattern | instances fixed | guard |
|---|---|---|
| admin page without its own session check | 12 | BH-01 test enumerates every `admin/**/page.tsx` |
| `useActionState` on an unguarded server action | 5 | `guardAction` |
| admin read through `unstable_cache` | 3 | - |

## Yield
| round | units | findings | confirmed | rejected | critical |
|---|---|---|---|---|---|
| 1 | admin auth x SEC, admin writes x ERR/STATE | 6 | 5 | 1 | 1 |
