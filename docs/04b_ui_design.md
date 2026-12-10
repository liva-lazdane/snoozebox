# SnoozeBox – UI Design

> Step 4b. Status: **final** (design v2 "night travel" – see section 2).
> Based on: [01_requirements.md](01_requirements.md) (FR-xx), [02_architecture.md](02_architecture.md) (ADR-03).

## 1. Design goals

| Goal | What it means for the design |
|---|---|
| **Calm** | It is an app for sleeping: soft night colours, lots of white space, no flashing |
| **Fast** | A tired traveler at 2 a.m. must get a NapPass in under 1 minute: few fields, big buttons |
| **Mobile first** (NFR-04) | Designed for a 360 px phone screen first, then wider screens |
| **Clear states** | Pod states always have the **same colour + icon + word** (never colour alone) |
| **Two languages** (NFR-03) | Czech default, English via the switch in the header; texts in `i18n/cs.json` + `en.json` |
| **Accessible** | Text contrast at least 4.5 : 1, every input has a label, works with keyboard only |

## 2. Style guide

> **v2 (after feedback):** the first version (lavender + purple, system font, emoji icons) looked
> too generic. New theme: **"night travel"** – a night sky with a moon, a station **departure board**
> for free pods, and the NapPass shown as a **boarding pass**. Real logo (pod + crescent + "z").

### Colours
| Name | Hex | Used for |
|---|---|---|
| Ink (night) | `#15123B` | header, hero, footer, departure board, terminal |
| Moon (primary accent) | `#FFC857` | main buttons, logo, highlights, free-pod lights |
| Cream (background) | `#FBF6EC` | page background |
| Paper | `#FFFFFF` | cards |
| Text | `#1A1733` | normal text |
| Muted text | `#625C82` | hints, secondary text |

### Pod state colours (always with icon + word)
| State | Colour | Icon | CZ / EN |
|---|---|---|---|
| free | green `#2E9E5B` | ✓ | Volno / Free |
| occupied | blue `#3B6FD8` | 🌙 | Obsazeno / Occupied |
| cleaning | amber `#C98A00` | 🧹 | Úklid / Cleaning |
| out_of_order | grey `#8A8799` | ⚠ | Mimo provoz / Out of order |
| overstay alert | red `#D64545` | ⏰ | Překročen čas / Overstay |

### Typography and shapes
- Fonts: **Fraunces** (soft serif, headings + logo) and **Figtree** (body text), both OFL-licensed,
  stored in `src/fe/vendor/fonts/` with Czech letters – works offline (ADR-13).
- Sizes: body 17 px, hero heading up to 86 px, section headings ~35 px, terminal 28 px+.
- Corners: 14 px on buttons, 22 px on cards. Main buttons have a "pressable" bottom edge.
- Spacing: multiples of 8 px.

### Reusable components (Web Components, ADR-03)
| Component | What it is |
|---|---|
| `<sb-header>` | logo, menu (changes with role), sign in / account, language switch `CZ · EN` |
| `<sb-footer>` | links: prices, about, contact |
| `<sb-pod-badge state="free">` | coloured pill with icon + word |
| `<sb-qr code="NP-…">` | draws the NapPass QR code |
| `<sb-toast>` | small message that disappears ("Payment successful") |
| buttons | `.btn-primary` (Night, white text), `.btn-secondary` (outline), `.btn-danger` |

## 3. Page map (who can go where)

```
                         ┌─────────────┐
                         │  home.html  │◄──── everyone starts here
                         └──────┬──────┘
     ┌──────────┬───────────┬───┴──────┬────────────┬────────────┐
     ▼          ▼           ▼          ▼            ▼            ▼
 prices.html  pay.html  sign_in.html  sign_up.html  (NapPass    (free pods
 (price list  (look up  ──► forgot_   (+ SMS code)   dialog)     list)
 + calculator) + pay)   password.html
                        ──► reset_password.html
                              │
                  signed in ──┼──────────────────────────┐
                              ▼                          ▼
                        account.html             dashboard.html  (operator only)
                        (my NapPass, history,    (live map, sessions, tariffs,
                         discounts, ISIC)         discounts, students, settings)

 terminal.html  (operator only – simulates the pod hardware, opened on the demo laptop)
```

## 4. Wireframes

Wireframes are **simple sketches** of a page: where things are, not the final look.

### 4.1 home.html – Home (FR-01, FR-02, FR-04)
```
┌──────────────────────────────────┐
│ 😴 SnoozeBox        CZ·EN  Sign in│
├──────────────────────────────────┤
│  Tired? Take a nap.              │
│  Quiet sleep pods at stations,   │
│  airports and campus.            │
│                                  │
│  [   Get your NapPass   ]        │  ← opens NapPass dialog
│  [ Pay for my stay ]             │  ← goes to pay.html
│                                  │
│  Free pods right now             │
│  ┌────────────────────────────┐  │
│  │ Letiště V. Havla T1  ✓ 4/6 │  │
│  │ Letiště V. Havla T2  ✓ 1/4 │  │
│  │ Praha hl. n.         ✓ 0/6 │  │  ← 0 shown in grey
│  │ Brno hl. n.          ✓ 3/4 │  │
│  │ Campus Pardubice     ✓ 2/4 │  │
│  └────────────────────────────┘  │
│                                  │
│  How it works                    │
│  ① Get NapPass ② Scan at pod     │
│  ③ Sleep  ④ Leave & pay online   │
│                                  │
│  From 30 CZK / 15 min →  Prices  │
└──────────────────────────────────┘
```

### 4.2 NapPass dialog on home (FR-01, UC-01) – 3 small screens
```
┌───────────────────┐  ┌───────────────────┐  ┌───────────────────┐
│ Get your NapPass  │  │ Enter the code    │  │ Your NapPass  ✓   │
│                   │  │ we sent to        │  │  ┌─────────────┐  │
│ Phone number      │  │ +420 777 123 456  │  │  │ ▓▓ ▓ ▓▓▓ ▓  │  │
│ [+420|777123456 ] │  │                   │  │  │ ▓ QR CODE ▓ │  │
│                   │  │ [ _ _ _ _ _ _ ]   │  │  │ ▓▓▓ ▓ ▓▓ ▓  │  │
│ We send you a     │  │                   │  │  └─────────────┘  │
│ code by SMS.      │  │ [   Confirm   ]   │  │    NP-7K3QX9      │
│                   │  │ Send again (0:45) │  │                   │
│ [  Send code  ]   │  │                   │  │ Save a screenshot!│
└───────────────────┘  └───────────────────┘  │ [Create account]  │
                                              └───────────────────┘
```

### 4.3 pay.html – Look up and pay a stay (FR-02, FR-03, UC-03)
```
┌──────────────────────────────────┐
│ Pay for your stay                │
│ NapPass code [NP-7K3QX9 ] [Find] │
├──────────────────────────────────┤
│ Praha hl. n. · Pod P3            │
│ 27. 11. 2026  22:00 → 08:00      │
│ 10 h 0 min · 40 × 15 min         │
│                                  │
│ Day / night tariff     1 360 CZK │
│ Long-stay discount      −464 CZK │
│ Discount code [STUDENT20] [Apply]│
│ STUDENT20 (−20 %)       −179 CZK │
│ ──────────────────────────────── │
│ Total                    717 CZK │
│                                  │
│ Card number [4111 1111 1111 1111]│
│ Expiry [12/28]   CVV [123]       │
│ [        Pay 717 CZK        ]    │
└──────────────────────────────────┘
States: "still inside – running price" · "already paid ✓" · "unknown NapPass"
```

### 4.4 prices.html – Price list + calculator (FR-09)
```
┌──────────────────────────────────┐
│ Prices                           │
│ ☀ Day   06–22   50 CZK / 15 min  │
│ 🌙 Night 22–06   30 CZK / 15 min  │
│                                  │
│ The longer you sleep, the less   │
│ you pay:                         │
│  0–2 h  full price               │
│  2–6 h  −30 %                    │
│  6 h +  −50 %   ★ best for nights│
│                                  │
│ Calculator                       │
│ From [22:00]  To [08:00]         │
│ → 896 CZK  (hotel ~2 500 CZK)    │
│                                  │
│ Students with ISIC: −20 %        │
└──────────────────────────────────┘
```

### 4.5 sign_up.html / sign_in.html / forgot_password.html / reset_password.html (FR-05–07)
```
┌──────────────────────────────────┐   Sign in:  E-mail, Password,
│ Create account                   │             [Sign in], "Forgot password?"
│ Name      [                    ] │   Forgot:   E-mail → [Send link]
│ E-mail    [                    ] │             "If the account exists, we sent a link"
│ Password  [                    ] │   Reset:    New password ×2 → [Save]
│ Phone     [+420|              ]  │
│ [ Send SMS code ]  Code [______] │
│ [        Create account        ] │
│ Already have one? Sign in        │
└──────────────────────────────────┘
```

### 4.6 account.html – My account (FR-10–14)
```
┌──────────────────────────────────┐
│ Hi Tereza 👋          [Sign out]  │
├──────────────────────────────────┤
│ My NapPass          ┌─────────┐  │
│ NP-7K3QX9           │   QR    │  │
│ +420 777 *** 456    └─────────┘  │
│ Status: ✓ ready  /  ⛔ blocked –  │
│         pay your last stay first │
├──────────────────────────────────┤
│ Student status                   │
│ ISIC [S420123456789A ] [Save]    │
│ ✓ Student – STUDENT20 available  │
├──────────────────────────────────┤
│ My discounts   STUDENT20 −20 %   │
├──────────────────────────────────┤
│ History                          │
│ 27.11. Praha hl.n. P3 10h 717 ✓  │
│ 25.11. Brno hl.n.  P1 40m 150 ⛔ │
│                          [Pay]   │
└──────────────────────────────────┘
```

### 4.7 dashboard.html – Operator (FR-20–29)
Tabs: **Live map · Sessions · Tariffs · Long stay · Discounts · Students · Settings**
```
┌───────────────────────────────────────────────────────────────┐
│ 😴 SnoozeBox · Operator                    CZ·EN  Martina ▾    │
├───────────────────────────────────────────────────────────────┤
│ [Live map] Sessions  Tariffs  Long stay  Discounts  Students  │
├───────────────────────────────────────────────────────────────┤
│ ⏰ 1 overstay: Praha hl. n. P2 (12 h 20 min)        [Show]     │
│                                                               │
│ Letiště V. Havla T1                                           │
│ ┌──────┐┌──────┐┌──────┐┌──────┐┌──────┐┌──────┐              │
│ │ P1 ✓ ││ P2 🌙 ││ P3 🧹 ││ P4 ✓ ││ P5 ⚠ ││ P6 ✓ │              │
│ │ Free ││ 1h05 ││Clean ││ Free ││ Out  ││ Free │              │
│ └──────┘└──────┘└──────┘└──────┘└──────┘└──────┘              │
│ Praha hl. n.                                                  │
│ ┌──────┐┌──────┐ …                                            │
│                                                               │
│ Click a pod → side panel:                                     │
│   P3 · Cleaning since 14:05                                   │
│   [Mark clean]  [Out of order]  [Open door]  [Close door]     │
│   Last door events: 14:05 open (exit) · 13:00 open (entry)    │
└───────────────────────────────────────────────────────────────┘
Updates every 5 s (ADR-09).
```
Other tabs = a **table + "New" button + edit/delete per row**, e.g. Discounts:
```
│ Code       Type     Value   Who        Active  Until     │
│ STUDENT20  percent  20 %    students   ✓       –    ✎ 🗑 │
│ FIRSTNAP   fixed    50 CZK  public     ✓       –    ✎ 🗑 │
```

### 4.8 terminal.html – Virtual pod terminal (FR-30–34)
Dark, big, kiosk style – it simulates the screen at the pod door.
```
 Setup (once):  Location [Praha hl. n. ▾]  Pod [P3 ▾]  [Start terminal]

 ┌─────────────────────────┐  ┌─────────────────────────┐  ┌─────────────────────────┐
 │  P3 · Praha hl. n.      │  │                         │  │                         │
 │                         │  │      🔓 Door open        │  │   ⛔ Door stays closed   │
 │   Scan your NapPass     │  │                         │  │                         │
 │  ┌───────────────────┐  │  │     Sleep well! 😴       │  │  Please pay your last   │
 │  │   [ camera view ] │  │  │                         │  │  stay first.            │
 │  └───────────────────┘  │  │                         │  │  snoozebox…/pay         │
 │  or type code [     ]   │  │                         │  │                         │
 │       ✓ Free · 50 CZK   │  │                         │  │                         │
 └─────────────────────────┘  └─────────────────────────┘  └─────────────────────────┘
        1. waiting                  2. accepted (green)          3. refused (red)

 ┌─────────────────────────┐  ┌─────────────────────────┐
 │  Inside · 1 h 05 min    │  │  🔓 Goodbye!             │
 │  Running price 250 CZK  │  │  1 h 05 min · 250 CZK   │
 │                         │  │  ┌─────┐ Scan to pay or │
 │  (30 min before 12 h:   │  │  │ QR  │ go to …/pay    │
 │   ⏰ reminder banner)    │  │  └─────┘                │
 │                         │  │  Pod → cleaning 🧹      │
 │   [   Leave pod   ]     │  │                         │
 └─────────────────────────┘  └─────────────────────────┘
        4. inside                   5. left
```

## 5. Texts and tone

- Friendly, short, "you". Example CZ / EN:
  - `Získat NapPass` / `Get your NapPass`
  - `Dobrou noc! 😴` / `Sleep well! 😴`
  - `Nejdřív prosím zaplaťte poslední pobyt.` / `Please pay your last stay first.`
- Error messages say **what happened and what to do**, never just "Error".
- Prices always with the unit: `50 Kč / 15 min` (CZ) · `50 CZK / 15 min` (EN).
- Dates: `27. 11. 2026 22:00` (CZ) · `27 Nov 2026, 22:00` (EN).
