# Structure spec: {{Client trading name}}

Write this before generating any layout (rule D5). The section order comes from how this sector's customers decide (L3, `references/sectors.md`), not from a template.

## Customer journey

- **Main visitor:** {{e.g. homeowner with a boiler fault, on a phone, often out of hours}}
- **What they need to see, in order:** {{1. we cover your area; 2. we can come today; 3. we're legitimate; 4. roughly what it costs; 5. how to reach us now}}
- **Primary action:** {{e.g. call}}; **secondary:** {{e.g. quote form}}; **primary CTA wording (identical on every page, B4):** "{{…}}"

## Pages

| Page | Path | Purpose | Kind (home/service/contact/other) |
|---|---|---|---|
| Home | `/` | {{…}} | home |
| {{Service}} | `/{{service}}/` | {{…}} | service |
| Contact | `/contact/` | {{…}} | contact |

## Home page sections

For each section: what it contains, its brief-sourced detail (C6), its composition and how dense it is.

| # | Section | Content and brief source | Composition (L7) | Vertical padding (L6) |
|---|---|---|---|---|
| 1 | {{Hero}} | {{H1 with service + area (C7); proof point; CTA + phone}} | {{e.g. 3fr/2fr, text left, real photo right}} | {{64px}} |
| 2 | {{…}} | {{…}} | {{…}} | {{…}} |

## Checks before building

- [ ] No centred hero with badge and two buttons (L1)
- [ ] At most one row of 3+ identical cards (L2)
- [ ] No pricing grid, logo strip, bento or unevidenced statistics (L4)
- [ ] At least one of the first three sections is not centred and not a 50/50 split (L7)
- [ ] First mobile screen: H1, primary CTA and phone visible (F10, L10)
- [ ] Primary CTA after each major section and at page end (F11)

## Responsive behaviour

- **375px:** {{what stacks, what hides, what stays visible (phone, CTA)}}
- **768px:** {{…}}
- **1024px and up:** {{visible navigation, at most 7 items (N1)}}
