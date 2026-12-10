# SnoozeBox – Requirements & Use Cases

> Step 1 of the project. Status: **final** – values marked *(example)* are demo values the operator can change.
> Market: **Czech Republic** (currency CZK, languages Czech + English).

## 1. Idea in one sentence

SnoozeBox is a web app for **self-service sleep pods**: you scan your NapPass QR code,
the pod door opens, you nap for 20 minutes or stay the whole night, you leave, and you pay online by card.

## 2. Problem

Students, commuters and travelers often have waiting time between lectures, trains or flights,
but there is **no quiet, private place to rest**. Benches are loud, cafés want you to order,
and a hotel is too expensive (and too far away) for a few hours. When a train or flight is
delayed overnight, travelers often sleep on the floor of the station or airport.

## 3. Users (personas)

| Persona | Who | What they want |
|---|---|---|
| **Tereza, student** (main group) | University student, gap between lectures | Cheap, fast power nap on campus, student discount with her ISIC card |
| **Jakub, commuter** | Waits at Praha hlavní nádraží | Rest safely for 30–60 min until the next train |
| **Sarah, traveler** | Flight from Prague Airport delayed until next morning | Sleep the whole night for less than a hotel |
| **Petr, shift worker** | Works night shifts | Sleep at night at a lower price |
| **Martina, operator** | Runs the pods | See which pods are free/dirty/broken, set prices, help users, notice misuse |

## 4. SnoozeBox at a glance

| Topic | SnoozeBox |
|---|---|
| Identification | **NapPass code** (shown as QR code), linked to a **phone number** |
| At the pod | **Pod terminal** scans the QR code in the browser (camera) |
| Access | **Pod door**, unlocked electronically |
| Prices | **Tariffs by time of day** (day / night), per started 15 min, + **long-stay discount** |
| Places | **Several locations** with **several pods** + live pod map |
| Roles | Guest, **napper** (account), operator |
| Key safety rule | **Exit always opens** – nobody can be locked in; an unpaid stay blocks the NapPass instead (see §8) |
| Discounts | Discount codes + **student discount only with a verified ISIC card** |
| Languages | Czech + English |
| Operations | Pod goes to **cleaning** after every stay; **maximum stay 12 h** |

## 5. Locations *(example)*

| Location | City | Pods |
|---|---|---|
| Letiště Václava Havla – Terminal 1 | Praha | 6 |
| Letiště Václava Havla – Terminal 2 | Praha | 4 |
| Praha hlavní nádraží | Praha | 6 |
| Brno hlavní nádraží | Brno | 4 |
| University campus | Pardubice | 4 |

## 6. Glossary

| Term | Meaning |
|---|---|
| **Pod** | One sleep cabin with a door that can be unlocked electronically |
| **Location** | A place with pods, e.g. *Praha hlavní nádraží* |
| **NapPass** | A personal code (e.g. `NP-7K3QX9`) shown as a QR code. It identifies who uses a pod. Every NapPass belongs to exactly **one verified phone number** |
| **Session** | One stay in a pod: from entering until leaving. Has start time, end time, price, payment status |
| **Napper** | Registered user (has an account with e-mail + password) |
| **Guest** | Visitor without an account (has a NapPass + phone number, but no e-mail/password) |
| **Operator** | Staff member who manages pods, tariffs and discounts |
| **Pod terminal** | The small screen at the pod door. In this project it is a *virtual* terminal (a web page) |
| **Pod state** | `free`, `occupied`, `cleaning`, `out_of_order` |
| **Blocked NapPass** | A NapPass with an unpaid session. It cannot open a pod until the session is paid |
| **Long-stay discount** | The longer you stay, the cheaper each extra 15 minutes gets |
| **Overstay** | A session that has been running for longer than the maximum stay (12 h) |
| **ISIC** | International Student Identity Card – proof that someone is a student |
| **Verification code** | A 6-digit code sent by SMS to prove that a phone number belongs to you |
| **CZK / haléř** | Czech koruna; 1 CZK = 100 haléřů |

## 7. Scope

**In scope:** everything in §9.

**Planned bonus (after all required functions work):** reservations – see §9 "Reservations" and D-07.

**Out of scope:** a real payment provider (card payment is only a stub),
real pod hardware (the door is simulated), real e-mail and **real SMS sending** (codes and
reset links are written to the server log), **real ISIC check** with the ISIC
database (we only check the format), native mobile app.

## 8. Business rules

### Entering, leaving, pod states
| ID | Rule |
|---|---|
| **BR-01** Entry | The door opens for a NapPass only if: the pod is `free`, the NapPass is **not blocked**, and the NapPass has **no other active session**. Otherwise the terminal shows the reason. |
| **BR-02** Exit | The exit door **always** opens (nobody can be locked in). Leaving ends the session and the price is calculated. |
| **BR-03** Blocking | A NapPass with an unpaid finished session is **blocked**. It is unblocked automatically when the session is paid. |
| **BR-04** Cleaning | After every session the pod goes to `cleaning`. Only an operator can set it back to `free`. |
| **BR-05** Out of order | An operator can set a pod to `out_of_order` at any time when it is not `occupied`, and back to `free`. |

### Price
| ID | Rule |
|---|---|
| **BR-06** Billing unit | The price is counted per **started 15 minutes** (minimum 1 unit). 15:00 min = 1 unit, 15:01 min = 2 units. |
| **BR-07** Tariff by time | Each unit is charged with the tariff that is valid **at the start of that unit**. *(example)* Day 06:00–22:00 = **50 CZK** per unit, night 22:00–06:00 = **30 CZK** per unit. Times are Czech local time (Europe/Prague). |
| **BR-08** Long-stay discount | The longer the stay, the cheaper each unit. *(example)* Hours 0–2: full price · hours 2–6: **−30 %** · from hour 6: **−50 %**. The operator can change these steps. Goal: people stay longer and an overnight stay is cheaper than a hotel. |
| **BR-09** Discount codes | After the long-stay discount, **one** discount code can be used at payment. Types: **percent** (e.g. `STUDENT20` = −20 %) or **fixed amount** (e.g. `FIRSTNAP` = −50 CZK). The result is never below 0 CZK. |
| **BR-10** Discount limits | A discount can be active/inactive, have a valid-until date, and be **public**, **assigned** to certain accounts, or **students only**. `FIRSTNAP` can be used only **once per NapPass**. |
| **BR-11** Rounding & money | All amounts are stored in **haléře** (integers) to avoid rounding errors. The final price is rounded to **whole CZK**. |
| **BR-12** Free session | If the final price is 0 CZK, the session is marked as paid without card payment. |
| **BR-13** Payment | Card payment is a stub: only the card format is checked (16 digits, expiry in the future, 3-digit CVV). Test card: `4111 1111 1111 1111`. |

### Fair use and anti-misuse
| ID | Rule |
|---|---|
| **BR-14** Maximum stay | A stay may be at most **12 hours**. 30 min before the limit the pod shows a reminder. At 12 h the session becomes an **overstay**: the operator gets an alert on the live map and should check the pod. The door still opens from the inside at any time (BR-02). The limit is **per stay**: after leaving and paying, the user can start a new stay right away (see D-06). |
| **BR-15** ~~Cooldown~~ | *Removed* – a paying customer may start a new stay right after the last one (D-06). |
| **BR-16** One NapPass per phone | Every NapPass needs a **verified phone number** (SMS code). One phone number = one NapPass. One account = one NapPass. So a person who does not pay cannot simply create a new e-mail or a new guest NapPass to get around the block. |
| **BR-17** Student status | Only accounts with an **ISIC card number** can use student discounts. The number must have the ISIC format (letter + 12 digits + letter, e.g. `S420123456789A`) and can be linked to **only one account**. The operator can remove a student status that looks wrong. |

### Price examples *(with the example values above)*

| Stay | Units | Calculation | Price |
|---|---|---|---|
| 14:00 → 14:40 (40 min) | 3 | 3 × 50 | **150 CZK** |
| same, student with `STUDENT20` | 3 | 150 − 20 % | **120 CZK** |
| 21:50 → 22:20 (30 min) | 2 | 50 (day) + 30 (night) | **80 CZK** |
| 23:00 → 23:10 with `FIRSTNAP` | 1 | 30 − 50 → not below 0 | **0 CZK** (BR-12) |
| **Delayed flight: 22:00 → 08:00** (10 h) | 40 | 22–24 h: 8 × 30 = 240 · 0–4 h: 16 × 30 × 0.7 = 336 · 4–6 h: 8 × 30 × 0.5 = 120 · 6–8 h: 8 × 50 × 0.5 = 200 | **896 CZK** (without long-stay discount: 1 360 CZK) |

### Pod state machine

```
          scan NapPass (BR-01)          exit (BR-02)
  free ───────────────────────► occupied ───────────► cleaning
   ▲  ▲                            │                     │
   │  │                     after 12 h: overstay         │
   │  │                     alert (BR-14), still         │
   │  │                     occupied                     │
   │  └──────────── operator marks clean (BR-04) ────────┘
   │
   └──► out_of_order ◄── operator (BR-05), from free or cleaning
```

## 9. Functional requirements

Priority: **M** = must have, **S** = should have, **C** = could have.

### Guest (no account)
| ID | Requirement | Prio |
|---|---|--- |
| FR-01 | Create a NapPass on the home page: enter phone number → enter SMS code → see NapPass as QR code + text code (BR-16) | M |
| FR-02 | Look up a session by NapPass code: status, duration, price, payment status | M |
| FR-03 | Pay an unpaid session by card, optionally with a discount code | M |
| FR-04 | See which pods are free at each location (read-only) | S |
| FR-05 | Sign up (name, e-mail, password, **phone number + SMS code**). If the phone already has a guest NapPass, it is moved into the new account | M |
| FR-06 | Sign in / sign out | M |
| FR-07 | Forgot password → reset link → set new password | M |
| FR-08 | Switch language Czech / English | M |
| FR-09 | See the price list (day/night tariff, long-stay steps) and a price calculator | S |

### Napper (registered) – everything a guest can do, plus
| ID | Requirement | Prio |
|---|---|--- |
| FR-10 | See own NapPass (QR) in the account; it is created at sign up | M |
| FR-11 | See own session history (date, location, pod, duration, price, paid?) | M |
| FR-12 | See discounts assigned to me | M |
| FR-13 | Pay own unpaid sessions directly from the history | S |
| FR-14 | Add an ISIC card number to get student status (BR-17) | M |

### Operator – everything a napper can do, plus (dashboard)
| ID | Requirement | Prio |
|---|---|--- |
| FR-20 | Create / edit / delete tariffs (name, price per 15 min, valid from–to time) | M |
| FR-21 | Create / edit / delete discounts (code, percent or fixed, active, valid until, public / assigned / students only) | M |
| FR-22 | See history of **all** sessions, filter by location / pod / payment status | M |
| FR-23 | Live pod map: all locations and pods with their state, updated automatically, **overstay alerts** highlighted | M |
| FR-24 | Manually open / close a pod door (e.g. to help a user) | M |
| FR-25 | Mark a pod as clean (`cleaning` → `free`) | M |
| FR-26 | Set a pod to `out_of_order` and back | M |
| FR-27 | Edit the long-stay discount steps and the maximum stay | S |
| FR-28 | See and remove student status of an account | S |
| FR-29 | Add / edit locations and pods – **not implemented** (Could have; locations and pods come from the demo data) | C |

### Pod terminal (virtual, simulates the hardware)
| ID | Requirement | Prio |
|---|---|--- |
| FR-30 | Select location + pod the terminal belongs to | M |
| FR-31 | **Enter:** scan NapPass QR with the camera or type the code → door opens if BR-01 is fulfilled, else show reason | M |
| FR-32 | **Exit:** press "Leave pod" → door opens always, session ends, price is shown with a link/QR to pay | M |
| FR-33 | Show a reminder 30 min before the maximum stay (BR-14) | S |
| FR-34 | Terminal calls to the backend are protected with a terminal API key | M |

### Reservations – bonus (D-07, D-08)
| ID | Requirement | Prio |
|---|---|---|
| FR-40 | A signed-in napper reserves a pod at a **location** for a **start time** (15-min steps, 15 min to 24 h ahead) and pays a **deposit** by card | C |
| FR-41 | See my reservations and cancel an upcoming one | C |
| FR-42 | At the reserved time, the terminal opens **any free pod** of that location for the NapPass with the reservation; walk-ins cannot take the held pods | C |
| FR-43 | Operator sees held pods (`reserved`) on the live map and a list of upcoming reservations | C |

### Reservation rules
| ID | Rule |
|---|---|
| **BR-18** Who | Only **signed-in** nappers with a NapPass. **One** active reservation per NapPass. A **blocked** NapPass (BR-03) cannot reserve. |
| **BR-19** Deposit | **100 CZK**, paid by card when reserving (stub, BR-13). It is **deducted** from the price of the stay. If the stay costs less than the deposit, the rest is not returned (the deposit is the minimum price). |
| **BR-20** Hold window | A pod is held from **10 min before** until **15 min after** the start time. The NapPass may open **any free pod** of that location in this window. |
| **BR-21** Walk-ins | During a hold window a walk-in (NapPass without a reservation there) is refused if the free pods are needed for reservations (`pod_reserved`). |
| **BR-22** Capacity | At the same time at most **half of the pods in service** of a location can be reserved – walk-in travelers keep a chance. |
| **BR-23** Cancel | Cancel **≥ 1 hour before** the start → deposit **refunded**. Later → deposit is **kept**. |
| **BR-24** No-show | Nobody comes until 15 min after the start → reservation expires, the pod is released, the deposit is **kept**. Calculated when needed – no timer (like ADR-10). |
| **BR-25** No pod | The holder arrives in the window but **all pods are occupied** (long stays) → reservation **failed**, deposit **refunded**. |

**Example:** reserve 14:00 at Brno, pay 100 Kč. Stay 14:05 → 15:05 (5 units × 50 = 250 Kč) → pay **150 Kč** at the end.

## 10. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-01 | **Stack:** plain HTML/CSS/JavaScript (no framework), Node.js + Express backend, PostgreSQL |
| NFR-02 | **Run:** the whole system starts with **one command** (`docker compose up`) |
| NFR-03 | **Languages:** Czech (default) and English for all screens; prices in CZK, dates in Czech format |
| NFR-04 | **Mobile first:** all napper pages work on a phone (QR code is shown on the phone) |
| NFR-05 | **Security:** passwords stored hashed (scrypt), login with signed token in an HttpOnly cookie, rate limit on login / sign-up / SMS codes, secrets not in git |
| NFR-06 | **Privacy (GDPR):** only store data that is needed (name, e-mail, phone, ISIC number, sessions). Guests have no name or e-mail – only phone + NapPass |
| NFR-07 | **Speed:** door decision on the terminal in under 1 second |
| NFR-08 | **Quality:** automated tests for the price calculation and the main API routes; API described in an OpenAPI file |
| NFR-09 | **Camera** works only on `localhost` or HTTPS (browser rule); typing the code always works as fallback |

## 11. Use cases

Diagrams: [use_case_diagram.puml](use_case_diagram.puml) (who does what) ·
[activity_diagram.puml](activity_diagram.puml) (the whole business process as a flow, picture: [diagrams/SnoozeBox_Activity.png](diagrams/SnoozeBox_Activity.png))

### UC-01 Create NapPass (Guest)
1. Guest opens the home page and clicks "Get a NapPass".
2. Guest enters a phone number → system sends a 6-digit SMS code (in this project: written to the log).
3. Guest enters the code → system creates a unique NapPass and shows it as QR + text.

**Alternative:** 2a. Phone number already has a NapPass → system shows "This number already has a NapPass" and offers to show it again after SMS verification.

### UC-02 Take a nap (Napper or Guest + Pod terminal) – main flow
1. User holds the NapPass QR in front of the pod terminal.
2. Terminal sends the code to the system.
3. System checks BR-01 → OK → starts a session, pod becomes `occupied`, **door opens**.
4. User sleeps. (30 min before 12 h the pod shows a reminder.)
5. User presses "Leave pod" → **door opens** (BR-02), session ends, price is calculated (BR-06 to BR-08).
6. Pod becomes `cleaning` (BR-04). Terminal shows the price and a link/QR to pay.

**Alternative flows**
- 3a. NapPass is blocked → door stays closed, message "Please pay your last stay first".
- 3b. Pod is not free → message "This pod is not available".
- 3c. NapPass unknown → message "Unknown NapPass".
- 4a. Stay reaches 12 h → overstay alert for the operator (BR-14).

### UC-03 Pay a session (Napper or Guest)
1. User enters the NapPass code (or opens the session from the history / link).
2. System shows duration and price (with long-stay discount).
3. User optionally enters a discount code → system shows the new price (BR-09, BR-10).
4. User enters card data → system checks the format (BR-13) → session is `paid`.
5. If the NapPass was blocked, it is unblocked (BR-03).

**Alternative flows**
- 1a. Unknown NapPass code → "We do not know this NapPass"; more than 60 look-ups per 15 min from one IP → `too_many_attempts`.
- 3a. Discount code unknown / expired / students only / not assigned to this account / already used → error, the price stays.
- 4a. Card format wrong or card expired → error, nothing is paid.
- 4b. Price is 0 Kč (e.g. FIRSTNAP or deposit) → no card needed, stay is `free` (BR-12).
- Security: the server accepts price preview and payment only together with the **NapPass code** of the stay – the stay number alone is not enough.

### UC-04 Sign up (Guest)
1. Guest opens "Registrace" and enters name, e-mail and a password (at least 8 characters).
2. Guest enters a phone number and clicks "Send code" → system sends a 6-digit SMS code (stub: log).
3. Guest enters the code and clicks "Create account".
4. System checks everything, creates the account and signs the guest in (login cookie).
5. If this phone already had a guest NapPass, it is **moved into the account**; otherwise a new NapPass is created (FR-05, BR-16).
6. System opens "Můj účet" with a welcome message.

**Alternative flows**
- 4a. E-mail already has an account → "Account with this e-mail already exists" (`email_taken`).
- 4b. Phone already belongs to another account → refused (`phone_taken`, BR-16: one account per phone).
- 4c. Password shorter than 8 characters / invalid e-mail / no name → form error, nothing is saved.
- 4d. SMS code wrong → `code_invalid`; code older than 10 min or already used → `code_expired`; after 5 wrong tries → `too_many_attempts`.
- 2a. More than 3 SMS codes for the same number in 10 minutes → `too_many_attempts` (rate limit).

### UC-05 Sign in · UC-06 Reset password (Guest)
- **UC-05:** e-mail + password → login cookie (7 days). Wrong password and unknown e-mail give the **same** message, so nobody can find out which e-mails exist.
- **UC-06:** e-mail → reset link (valid 1 h, works only once) → new password (min. 8 characters) → sign in. The answer is the same whether the e-mail exists or not.

### UC-07 View own history and discounts (Napper)
1. Napper opens "Můj účet" → system shows the NapPass (QR, ready / blocked), the discounts this account may use and all stays with price and status.
2. For an unpaid stay the napper clicks "Zaplatit" → continues with UC-03.

### UC-08 Add ISIC card (Napper)
1. Napper opens "Můj účet" → card "Studentská sleva" and enters the ISIC number (spaces allowed).
2. System checks the format: letter + 12 digits + letter (BR-17).
3. System checks that no other account uses this ISIC (BR-17).
4. System saves it → the account gets **student status** → `STUDENT20` appears under "Moje slevy".

**Alternative flows**
- 2a. Wrong format → "An ISIC number looks like: letter, 12 digits, letter" (`isic_invalid`), nothing is saved.
- 3a. ISIC already used by another account → `isic_taken`.
- 4a. Napper removes the ISIC ("Odebrat") → student status and `STUDENT20` disappear.
- 4b. Operator removes a suspicious student status in the dashboard (FR-28) → same effect.

### UC-09 Manage tariffs and long-stay steps (Operator)
1. Operator opens Dashboard → tab "Ceny".
2. Operator changes a tariff (name, from–to time, price per 15 min, active) or adds a new one, and clicks "Save".
3. System checks every tariff and that **every quarter hour of the day has exactly one active tariff**.
4. System saves the list → the new prices are used immediately (price list, calculator, new stays).
5. Operator edits the long-stay steps (from hour, % discount) and the maximum stay, and clicks "Save".
6. System checks and saves them.

**Alternative flows**
- 3a. Part of the day has no active tariff → `tariffs_gap`; two active tariffs overlap → `tariffs_overlap`; nothing is saved.
- 3b. Missing name, same from/to time or price ≤ 0 → error, nothing is saved.
- 6a. First step does not start at 0 h, discount over 90 %, two steps at the same hour, or max. stay outside 1–24 h → error, nothing is saved.
- Note: stays that already ended keep their saved price – tariff changes never change old stays.

### UC-10 Manage discount codes (Operator)
1. Operator opens Dashboard → tab "Slevové kódy" → "+ Nový kód".
2. Operator enters code, type (percent / fixed amount), value, for whom (everyone / students / selected accounts), optional "valid until" and "once per NapPass".
3. System checks the input and saves the code → it can be used on the pay page.
4. Operator can edit a code (also rename it) or delete it (two clicks: "Opravdu smazat?").

**Alternative flows**
- 3a. Code already exists → `discount_code_taken`.
- 3b. Invalid code (not 3–20 letters/digits), value ≤ 0 or percent > 100 → error.
- 3c. "Selected accounts" with an e-mail that has no account → `discount_emails_invalid`.
- 4a. A deleted code cannot be used any more; stays that used it keep their price and the code text.

### UC-11 Monitor pods (Operator)
1. Operator opens Dashboard → tab "Živá mapa". The map **updates itself every 5 seconds** (ADR-09).
2. System shows counters (free, occupied, cleaning, out of order, overstay) and all pods per location in their colours.
3. Operator clicks a pod → details: state since, NapPass and running price (if occupied), last door actions.
4. Operator chooses an action:
   - **UC-12 Mark clean:** cleaning → free (BR-04)
   - **UC-13 Out of order / back in service:** free or cleaning → out of order → free (BR-05)
   - **UC-14 Open / close door manually:** logged with the operator's name (FR-24)
5. System saves the change → the map and the pod terminal show it within 5 seconds.

**Alternative flows**
- 2a. A stay is longer than 12 h → red **overstay** alert at the top + red pod tile (BR-14); "Zobrazit" opens that pod.
- 2b. A reservation is in its hold window → free pod shown as "📌 Rezervováno" (BR-20).
- 4a. Pod is occupied → state buttons are not offered, the server refuses changes (`pod_occupied`) – only the terminal (the napper leaving) ends a stay.
- 4b. Not allowed change (e.g. free → occupied by hand) → `invalid_transition`.

### UC-15 View all sessions (Operator)

## 12. Decisions log

| # | Question | Decision |
|---|---|---|
| D-01 | Maximum stay? | **12 h per stay**, so delayed travelers can stay the night; after 12 h the operator is alerted (BR-14) |
| D-02 | Discounts for long stays? | **Yes**, the longer you stay, the cheaper each unit gets (BR-08) |
| D-03 | Who gets the student discount? | Only accounts with a valid **ISIC card number** (BR-17) |
| D-04 | NapPasses per account? | **One**, linked to a **verified phone number**, also for guests (BR-16) |
| D-05 | Country? | **Czech Republic**: Czech + English, CZK, Czech locations (§5) |
| D-06 | Cooldown after a long stay? | **No.** A paying customer may start a new stay right away. The 12 h limit is per stay, not a daily limit. Misuse is still limited by: unpaid stay blocks the NapPass (BR-03), one NapPass per phone (BR-16), overstay alert (BR-14) |
| D-07 | Reservations (booking in advance)? | **Yes, as a bonus after all required functions are done.** Useful for travelers who know they need a pod (e.g. early train). First: all required functions, then reservations (FR-40 to FR-43) |
| D-08 | How do reservations work? | **Deposit of 100 CZK**, deducted from the stay, kept on a no-show (so a no-show is not a complete loss). **Free cancellation until 1 h before.** **Account required.** Location-based hold (any free pod), max. half of the pods reservable (BR-18 to BR-25) |
