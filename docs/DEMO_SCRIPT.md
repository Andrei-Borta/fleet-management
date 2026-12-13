# Demo video: script and storyboard (5 min)

One continuous story through the four roles. The fleet manager watches the fleet move live on the
map and adds an excavator. A site manager books it after a conflict, and the fleet manager approves
it. An operator's safety check blocks a loader with failed brakes, a mechanic repairs it, and the
site costs show what the repair did to the budget.

| Time | Role | Scene |
|---|---|---|
| 0:00–0:20 | – | 1. The problem |
| 0:20–1:05 | Fleet manager | 2. Dashboard → **live fleet map** (a machine on the road, a site's crew moving) |
| 1:05–1:25 | Fleet manager | 3. Add the CAT 323 excavator |
| 1:25–2:10 | Site manager | 4. Request a machine → **conflict** → request the suggested alternative |
| 2:10–2:45 | Fleet manager | 5. Approvals inbox: approve, then reject the request that now conflicts → calendar |
| 2:45–3:25 | Operator | 6. Today board → safety check → failed brakes → **machine blocked** |
| 3:25–4:15 | Mechanic | 7. Maintenance board → plan, start, parts and labour, complete |
| 4:15–4:45 | Fleet manager | 8. Site costs: the repair pushes Pipera further over budget |
| 4:45–5:00 | – | 9. Wrap-up |

The video has a **voice-over and subtitles**. The narration for each scene is in
[`DEMO_VOICEOVER.md`](DEMO_VOICEOVER.md), written for a text-to-speech voice. The subtitles are short
captions of the key points (34 cues, at most two lines of about 45 characters, 5–12 s each), in
[`demo-subtitles.srt`](demo-subtitles.srt), ready to import into the video editor. Every name and number below comes from a dry run on a fresh seed on
13 Dec 2026 (see [Dry run](#dry-run)). The screenshots in [`images/`](images) come from the same run.

---

## Before recording

1. **Same-day seed.** Seed dates move with the run date, so record on the day you seed. In `backend/`:
   ```powershell
   .\.venv\Scripts\Activate.ps1
   python seed.py --reset
   ```
   Then start the backend and the frontend in dev mode (`npm start`, http://localhost:4200). Dev mode
   matters: its sign-in page has one-click **Demo accounts** buttons, which the production build hides.
2. **Start the GPS simulator** in its own terminal, from `backend/`, and leave it running for the whole
   recording:
   ```powershell
   python -m scripts.gps_simulator
   ```
   It moves every machine every 5 s, and the maps glide them between fixes. Start it after the reseed:
   it reads the machines when it starts.
3. **Dates.** `T` is the day you seed. Booking dates here are offsets from `T`. For a recording on
   **13 Dec 2026**: T+7 = 20 Dec, T+11 = 24 Dec.
4. **Browser.** 1920×1080 window, zoom 100%, light theme, one tab, bookmarks bar and extensions
   hidden. Sign in as **Fleet manager** before you start, so the first clip opens on the dashboard.
5. **Switching users** (between scenes): the user menu at the bottom left → **Log out** → under
   *Demo accounts*, the next role. Cut on the switch.
6. **Hold to confirm.** Critical actions confirm with a **one-second hold** of the mouse button: the
   critical checklist answers, *Submit and block machine*, *Reject* and *Complete*. A plain click only
   shows a hint. Hold until the button's fill completes, then let go.
7. **Do not touch the data before recording.** Each scene relies on what the previous one created. To
   retake from the start, stop the simulator, reseed and start it again.
8. **Recording.** 1080p, no audio needed. Record each scene as its own clip, then generate each
   scene's voice-over from [`DEMO_VOICEOVER.md`](DEMO_VOICEOVER.md) and lay it under its clip. If the
   audio and the clicks drift apart, slow your mouse rather than speeding up the voice.
9. **Subtitles.** Import `docs/demo-subtitles.srt`, then nudge each cue to the moment its click happens.
   Leave the bottom ~15% of the frame free of important UI (the subtitles sit there).

---

## Storyboard

Each scene lists the click path (**bold** = what you click or type), what must be on screen, and the
subtitles with their times. Move the mouse slowly and pause on each result long enough to read its
subtitle twice.

### 1. The problem (0:00–0:20)

**Screen:** title card "Fleet Management", then the dashboard with no clicks.

| Time | Subtitle |
|---|---|
| 0:00–0:05 | Construction fleets: dozens of machines / across many sites |
| 0:05–0:10 | Where is each machine right now? |
| 0:10–0:15 | Double bookings, and broken machines / that keep working |
| 0:15–0:20 | Fleet Management: one place for machines, / bookings, repairs and costs |

### 2. Fleet manager: overview and the live map (0:20–1:05)

![Dashboard](images/dashboard.png)

**Click path**
1. Dashboard. Point at the **Top priority** card, then the KPI tiles, then the **Fleet map** card.
2. **Open map** (or side nav **Map**). Let it run for a few seconds without touching it.
3. Zoom towards Bucharest's south-east until the **Hitachi ZX210 Excavator** is visible on the road,
   and click it: its popup shows when it was last seen.
4. **Location** → **A1 Highway Section 4**. The map frames the site's five machines.

**On screen:** *Top priority*: **Volvo EC220E Excavator**, defective, with a critical defect
"Hydraulic oil leak from the main boom cylinder". KPIs: **30** machines, **12** available, **15** on
sites, **2** in the workshop (1 defective). The map header counts the machines with a position (29)
and one is **offline** (JCB 3CX Backhoe Loader). The Hitachi ZX210 has a transfer today and drives the
real road from the Main depot to North Ring Road. On A1 Highway Section 4 the five machines glide
inside the work area.

![Fleet map](images/fleet-map.png)

| Time | Subtitle |
|---|---|
| 0:20–0:27 | Fleet manager: the whole fleet at a glance |
| 0:27–0:35 | Top priority: a critical defect / on the Volvo excavator |
| 0:35–0:43 | Every machine reports its GPS position / every few seconds |
| 0:43–0:53 | The Hitachi excavator is on the road / from the depot to North Ring Road |
| 0:53–1:05 | One site's crew, moving live / inside its work area |

### 3. Fleet manager: a new excavator (1:05–1:25)

**Click path**
1. Side nav **Equipment** → **Add equipment**.
2. Name **CAT 323 Excavator**, Type **excavator**, Serial number **CAT323-0001**,
   Hourly cost (RON) **190** → **Save**.

**On screen:** the edit frame's photo switches to an excavator as you type the type. After saving, the
CAT 323's page opens, *Available*.

| Time | Subtitle |
|---|---|
| 1:05–1:15 | A new excavator arrives |
| 1:15–1:25 | CAT 323 joins the fleet / and can be booked at once |

### 4. Site manager: request, conflict, alternative (1:25–2:10)

**Click path**
1. Log out → **Site manager**.
2. Side nav **Sites** → **North Ring Road** → **Reserve equipment**.
3. Start date **T+7**, End date **T+11**.
4. **Equipment** → search **CAT 320** → **CAT 320 Excavator** (marked *Unavailable for these dates*)
   → **Submit request**.
5. Next to **CAT 323 Excavator** → **Request this**.

**On screen:** *Equipment unavailable*: "This equipment is reserved from **T-1** to **T+9**" (12 to
22 Dec). Alternatives: **JCB 220X Excavator**, *Recommended* ("free for the whole period, lowest cost,
closest"), and **CAT 323 Excavator**. After *Request this*: "Request sent" and the reservations list.

![Reservation conflict](images/reservation-conflict.png)

| Time | Subtitle |
|---|---|
| 1:25–1:33 | Site manager at North Ring Road / needs an excavator next week |
| 1:33–1:43 | First choice: the CAT 320 |
| 1:43–1:53 | Conflict: it's already booked. / The app names the overlapping booking. |
| 1:53–2:03 | Free excavators for exactly those dates, / the best match first |
| 2:03–2:10 | One click requests the new CAT 323 |

### 5. Fleet manager: approvals and the calendar (2:10–2:45)

**Click path**
1. Log out → **Fleet manager**. Side nav **Reservations** (the *Pending* tab opens).
2. On **CAT 323 Excavator**, North Ring Road, T+7–T+11 → **Approve**.
3. On the seeded **CAT 320 Excavator**, North Ring Road, T+7–T+11 → **Approve**. The inbox explains
   the conflict. Then **hold Reject**.
4. Side nav **Calendar**, month view.

**On screen:** after the first approval, the CAT 323 leaves the *Pending* list. The CAT 320 approval
fails with "Equipment is already booked or in maintenance for this period" and lists **Booking at
North Ring Road, 12–22 Dec (approved)**. The calendar shows the CAT 323 at North Ring Road from T+7 to
T+11, next to planned maintenance.

![Approval conflict in the inbox](images/approvals-conflict.png)

| Time | Subtitle |
|---|---|
| 2:10–2:18 | Fleet manager: the approvals inbox |
| 2:18–2:26 | Approving re-checks the fleet: / the CAT 323 is approved |
| 2:26–2:36 | An older CAT 320 request now conflicts. / The inbox shows why, so it's rejected. |
| 2:36–2:45 | The booking is on the calendar, / next to the planned maintenance |

### 6. Operator: safety check and auto-block (2:45–3:25)

![Today board](images/today-board.png)

**Click path**
1. Log out → **Operator** (lands on **Operations**, *Today* tab).
2. On **CAT 950M Loader** (Pipera Business Park) → **Start check**.
3. **Brakes** → **hold Not OK**. **Lights and indicators**, **Fluid or hydraulic leaks**,
   **Tires or tracks** → **hold OK**. **Horn and warning signals**, **Mirrors and visibility** →
   **OK** (a click is enough for these).
4. Pause on the red warning, then **hold Submit and block machine**.

**On screen:** every machine is *Not checked* at the start of the day. In the dialog: "Do not operate
this machine. Submitting blocks it because Brakes failed." After submitting, the loader's card shows
*Blocked* with the failed item.

![Safety check](images/safety-check.png)

| Time | Subtitle |
|---|---|
| 2:45–2:53 | Operator: today's machines and their checks |
| 2:53–3:03 | Safety check on the CAT 950M loader. / Critical answers need a one-second hold. |
| 3:03–3:13 | The brakes fail: / "Do not operate this machine" |
| 3:13–3:25 | Submitting records a critical defect / and blocks the loader |

### 7. Mechanic: repair with parts and labour (3:25–4:15)

**Click path**
1. Log out → **Mechanic** (lands on **Maintenance**). *Open defects* lists the CAT 950M Loader.
2. On the CAT 950M Loader → **Plan repair**. The card appears in **Planned**.
3. On the card → **Start**. It moves to **In progress**.
4. **Parts and labour** → Part name **Brake pad set**, Qty **2**, Unit cost (RON) **350** → **Add part**;
   Hours **3**, Rate (RON/h) **150** → **Save labour** → **Close**.
5. **Hold Complete**.

**On screen:** the dialog's total reads **1.150,00 RON** (700 parts + 450 labour). After *Complete* the
card is in **Done** ("Safety checklist failure: Brakes", 1 part, 3 h labour, 1.150,00 RON) and the
defect is gone from *Open defects*.

![Parts and labour](images/parts-and-labour.png)

| Time | Subtitle |
|---|---|
| 3:25–3:33 | Mechanic: the new defect is waiting / on the maintenance board |
| 3:33–3:43 | Plan the repair, then start it. / The loader is now in the workshop. |
| 3:43–3:55 | Log parts and labour: / 2 brake pad sets, 3 hours |
| 3:55–4:03 | Total repair cost: 1.150 RON |
| 4:03–4:15 | Complete: the defect is resolved / and the loader is available again |

![Maintenance board after the repair](images/maintenance-board.png)

### 8. Fleet manager: costs against budget (4:15–4:45)

**Click path**
1. Log out → **Fleet manager**. Top bar **Site costs**. Pause on the totals and the bars.
2. Click the **Pipera Business Park** row: its breakdown opens under it.
3. Optional: the **Over budget** filter, then **All** again.

**On screen:** the totals: **1** site over budget (Pipera Business Park) and **1** close to the limit
(Dambovita Bridge). Each site is a bar of hours, fuel and maintenance against its own budget, worst first.
Pipera's bar runs past the budget line, hatched red, at **141.35%** (5.654,00 of 4.000,00 RON). Before
the repair it was 112.6% (4.504,00 RON of logged hours and fuel). Its breakdown shows the 1.150 RON repair
under maintenance and "Over budget by 1.654,00 RON". Dambovita Bridge is at **90.59%**.

![Site costs](images/site-costs.png)

| Time | Subtitle |
|---|---|
| 4:15–4:23 | Fleet manager: site costs against budget |
| 4:23–4:33 | Logged hours, fuel and repairs are charged / to the site that had the machine |
| 4:33–4:45 | Pipera Business Park: 113% → 141%, / visible today, not at month end |

### 9. Wrap-up (4:45–5:00)

**Screen:** the live map once more (A1 Highway Section 4), then the closing card with the team names.

| Time | Subtitle |
|---|---|
| 4:45–4:52 | Live positions. No double bookings. / Broken machines blocked. |
| 4:52–5:00 | Every cost visible per site, / the day it happens |

---

## If something goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| The map's machines don't move | The simulator isn't running, or it started before the reseed | Restart `python -m scripts.gps_simulator` |
| The Hitachi ZX210 isn't on the road | Its transfer is dated the seed's day; it reached North Ring Road already, or you seeded on another day | Restart the simulator: the drive starts again from the depot |
| The sign-in page has no *Demo accounts* buttons | You're on the production build | Use dev mode (`npm start`), or type the demo email and password |
| A button does nothing on click | It's a hold-to-confirm button (a hint appears) | Hold it for a second |
| CAT 320 doesn't conflict | Dates outside T-1…T+9, or seeded on another day | Check the dates, reseed today |
| CAT 323 isn't among the alternatives | It wasn't saved with type `excavator` | Edit its type, or reseed and redo scene 3 |
| Pipera doesn't reach 141% | The repair was planned on another day than the loader's booking | Reseed and record on one day |
| Any scene fails mid-take | Data left over from a previous take | Stop the simulator, `seed.py --reset`, restart it, start again from scene 2 |

---

## Seed data per scene

From a fresh `python seed.py --reset`. The seed moves every date by the days between its reference day
and the day it runs, so the offsets from `T` always hold.

| Scene | Seed records | Expected result |
|---|---|---|
| Dashboard and map | 30 machines; the Volvo EC220E has an open critical defect; the Hitachi ZX210 has an approved transfer dated `T` from the Main depot to North Ring Road | 12 available, 15 on sites, 1 in the workshop (Volvo L120H), 1 defective, 1 retired. 29 machines on the map, 1 offline (JCB 3CX). The fleet manager's bell has 4 notifications. |
| Request → conflict | CAT 320 approved at North Ring Road T-1…T+9 | A request for T+7…T+11 conflicts. Alternatives: JCB 220X (recommended) and the new CAT 323. Hitachi ZX210 and Komatsu PC210 are booked over those dates; the Volvo EC220E is defective. |
| Approvals | Pending CAT 320 request at North Ring Road T+7…T+11 | Approving it returns the conflict, so it is the one to reject. |
| Safety check | CAT 950M Loader booked at Pipera Business Park T-3…T+4 | A failed critical item records a critical defect and the loader becomes *Defective*. |
| Repair | The CAT 950M defect | *Plan repair* schedules it for today, inside the Pipera booking, so its cost goes to Pipera. *Complete* resolves the defect and the loader is *Available*. |
| Costs | 21 usage logs and the seeded repairs | Pipera 112.6% before the repair, 141.35% after (+1.150 RON). Dambovita Bridge 90.59%, North Ring Road 0.28%, A1 Highway Section 4 1.2%. |

Also on screen: the maintenance board's seeded work. Planned: automatic revisions for the Volvo EC220E
and CAT D8 (both overdue) and the CAT 320's 500-hour revision. In progress: the Volvo L120H hydraulic
hose. Done: the Tadano ATF 60 hook latch (845 RON).

## Dry run

Run on 13 Dec 2026 on a fresh seed with the simulator running, every scene in order, through the UI
(a Playwright script driving the dev build): the CAT 323 added; the conflict and its alternatives
(JCB 220X, CAT 323); the CAT 323 approved and the conflicting CAT 320 rejected; the safety check
blocking the loader (*Defective*); the repair (in progress, 1.150,00 RON, then *Available*); and the
costs (Pipera 141.35%). The screenshots in `docs/images/` were taken during this run.

The same flow is covered by the Playwright specs `demo-flow`, `reservation-form`, `operations-today`,
`maintenance-work`, `map`, `site-map` and `costs`, which pass on `main`.

Do one full rehearsal on the recording machine before the final take, checking that each scene's clicks
fit inside its subtitle timings.
