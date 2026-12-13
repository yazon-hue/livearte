# Design contract: {{Client trading name}}

Fill in every field before building (rule D1). QA checks the site against this file, and a cross-client check (T12, K13, D4) compares it with other live clients. Where a field says "source", name the brief field or artefact. A blank source means the decision isn't allowed.

## Brand basis

- **Three personality adjectives (T11):** {{adjective}}, {{adjective}}, {{adjective}}
  - Source: {{e.g. owner call, 3 December 2026; their own phrase "no-nonsense"}}
- **Voice profile (C17):** {{2–3 sentences: how the owner writes; words they use for their work; I or we; sentence length}}
  - Source: {{e.g. 9 customer emails supplied 1 December 2026}}

## Colour (K5, K6, K7)

| Role | Token | OKLCH | Source artefact |
|---|---|---|---|
| Primary | `color.primary` | {{oklch(…)}} | {{e.g. van livery, photo van-side.jpg}} |
| Primary (dark) | `color.primary-strong` | {{oklch(…)}} | Derived from the primary |
| Accent | `color.accent` | {{oklch(…)}} | {{e.g. hi-vis on uniform}} |
| Ink | `color.ink` | {{oklch(…)}} | Tinted neutral, same hue as the primary |
| Surface | `color.surface` | {{oklch(…)}} | Tinted neutral |
| Line | `color.line` | {{oklch(…)}} | Tinted neutral, at least 3:1 on surface (K10) |

- **Dominant colour and where the accent goes:** {{e.g. surface dominates; accent only on the primary button and focus ring}}
- **Contrast checked (K9):** ink on surface {{x.x}}:1; surface on primary {{x.x}}:1; accent on {{…}} {{x.x}}:1
- **Escape-palette check (K4):** {{"none used", or the artefact that justifies it}}

## Type (T1, T2, T9, T11)

| Use | Family | Weights | Why it fits the three adjectives (one sentence) |
|---|---|---|---|
| Headings | {{family}} | {{700}} | {{…}} |
| Body | {{family}} | {{400, 600}} | {{…}} |

- **Tier B rationale (T2), if used:** {{why this font, despite being a common AI fallback}}
- **Scale:** body {{1.125rem}}, line height {{1.5}}; H1 {{clamp(…)}} (at least 2.5× body on desktop, T8)

## Shape and space

- **Radius tokens (L8):** {{e.g. 4px for controls, none for images}}
- **Spacing scale (L5):** 4, 8, 12, 16, 24, 32, 48, 64, 96, 128px
- **Section rhythm (L6):** {{e.g. proof sections tight (48px), story sections loose (96px)}}

## Layout idea

{{One paragraph. The organising idea for the whole site, e.g. "a job sheet: each section reads like a line on a quote, with prices aligned right". Not "modern and clean".}}

## Signature detail

{{One distinctive, ownable detail that comes from the business, e.g. "postcode districts set as badges in the van's yellow". It must not be a generic effect.}}

## Imagery (I1, I4, I5)

- **Usable real photos:** {{count}}; type-led fallback: {{yes/no}}; shot list sent: {{date}}
- **Treatment for mixed sources:** {{e.g. none needed / warm grade / duotone primary on ink}}

## Motion (M1–M8)

- **The one moment:** {{e.g. "hero photo settles 8px on load, 300ms ease-out"}} or "none"
- **Reduced motion:** {{what changes}}

## Cross-client check (T12, K13, D4)

- **Same town and sector live clients checked:** {{names or "none"}}
- **Heading font clash:** {{none}}
- **Nearest primary hue:** {{client, Δhue °}} (must be at least 30°)
