# Demo video: script and storyboard (5 min)

One continuous story through the four roles, with the smart features called out as they appear. The
fleet manager watches the fleet move live on the map, sees which services the app predicts and which
revisions it has already planned on its own, and adds an excavator. A site manager, looking at the
site's own live map, books it after a conflict, helped by a recommendation that explains itself. The
fleet manager approves it. An operator's safety check blocks a loader with failed brakes, a mechanic
repairs it, and the site costs show what the repair did to the budget.

| Time | Role | Scene | Smart feature on screen |
|---|---|---|---|
| 0:00–0:15 | – | 1. The problem | |
| 0:15–0:55 | Fleet manager | 2. Dashboard → **live fleet map** | **Live GPS map**: a machine on the road, a site's crew moving |
| 0:55–1:20 | Fleet manager | 3. **Predictive maintenance** | **Service forecast** and **automatic revisions** |
| 1:20–1:35 | Fleet manager | 4. Add the CAT 323 excavator | |
| 1:35–2:20 | Site manager | 5. Site map → request → **conflict** → recommended alternative | **Site map**, **smart recommendation** with its reasons |
| 2:20–2:58 | Fleet manager | 6. Approvals inbox: approve, reject the request that now conflicts → calendar | Conflict re-check on approval; revisions on the calendar |
| 2:58–3:30 | Operator | 7. Today board → safety check → failed brakes → **machine blocked** | Auto-block |
| 3:30–4:15 | Mechanic | 8. Maintenance board → plan, start, parts and labour, complete | **Auto** revisions on the board |
| 4:15–4:45 | Fleet manager | 9. Site costs: the repair pushes Pipera further over budget | Budget bars |
| 4:45–5:00 | – | 10. Wrap-up | |

The video has a **voice-over and subtitles**. The narration for each scene is in
[`DEMO_VOICEOVER.md`](DEMO_VOICEOVER.md), written for a text-to-speech voice. The subtitles are short
captions of the key points (34 cues, at most two lines of about 45 characters, 5–12 s each), in
[`demo-subtitles.srt`](demo-subtitles.srt), ready to import into the video editor. Every name and number
below comes from a dry run on a fresh seed on 13 Dec 2026 (see [Dry run](#dry-run)). The screenshots in
[`images/`](images) come from the same run.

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
subtitle twice. When the narration names a smart feature, **hover over it or circle it with the mouse**
so the viewer's eye lands on it.

### 1. The problem (0:00–0:15)

**Screen:** title card "Fleet Management", then the dashboard with no clicks.

| Time | Subtitle |
|---|---|
| 0:00–0:05 | Construction fleets: dozens of machines / across many sites |
| 0:05–0:10 | Where is each machine? When is it due? / Who booked it twice? |
| 0:10–0:15 | Fleet Management: one place for machines, / bookings, repairs and costs |

### 2. Fleet manager: overview and the live map (0:15–0:55)

![Dashboard](images/dashboard.png)

**Click path**
1. Dashboard. Point at the **Top priority** card, then the KPI tiles.
2. **Open map** on the *Fleet map* card. Let it run for a few seconds without touching it.
3. Zoom towards Bucharest's south-east until the **Hitachi ZX210 Excavator** is visible on the road,
   and click it: its popup shows when it was last seen.
4. **Location** → **A1 Highway Section 4**. The map frames the site's five machines.

**On screen:** *Top priority*: **Volvo EC220E Excavator**, defective, with a critical defect
"Hydraulic oil leak from the main boom cylinder". KPIs: **30** machines, **12** available, **15** on
sites, **2** in the workshop (1 defective). On the map, one machine is **offline** (JCB 3CX Backhoe
Loader). The Hitachi ZX210 has a transfer today and drives the real road from the Main depot to North
Ring Road. On A1 Highway Section 4 the five machines glide inside the work area.

![Fleet map](images/fleet-map.png)

| Time | Subtitle |
|---|---|
| 0:15–0:23 | Fleet manager: the most urgent problem first, / then the whole fleet in four numbers |
| 0:23–0:33 | Live map: every machine reports / its GPS position every few seconds |
| 0:33–0:43 | The Hitachi excavator is on the road / from the depot to North Ring Road |
| 0:43–0:55 | One site's crew, moving live / inside its work area |

### 3. Fleet manager: predictive maintenance (0:55–1:20)

**Click path**
1. Side nav **Dashboard**, scroll down to the **Service forecast** card. Hover over the first rows.
2. The **bell** (top right): two *Revision planned* notifications. Click away to close it.
3. Side nav **Maintenance**. Hover over the **Auto** tag on the Volvo EC220E and CAT D8 cards in
   *Planned*.

**On screen:** *Service forecast*: when each machine's next service is expected, from its engine
hours or its service interval: the Volvo EC220E and the CAT D8 **Due now**, then the Komatsu D65
(T+10), the Manitowoc 10000 (T+20) and more. The bell: "Revision planned: CAT D8 Bulldozer" and
"Revision planned: Volvo EC220E Excavator", plus the two *Service due* notices that triggered them. On
the board, both revisions carry the **Auto** tag ("Planned automatically from the service interval")
and the description "Scheduled revision (auto)". Nobody created them.

| Time | Subtitle |
|---|---|
| 0:55–1:03 | Service forecast: each machine's next service, / predicted from how much it works |
| 1:03–1:11 | Due machines get a revision planned / automatically, and the team is notified |
| 1:11–1:20 | On the maintenance board: / tagged Auto, created by nobody |

### 4. Fleet manager: a new excavator (1:20–1:35)

**Click path**
1. Side nav **Equipment** → **Add equipment**.
2. Name **CAT 323 Excavator**, Type **excavator**, Serial number **CAT323-0001**,
   Hourly cost (RON) **190** → **Save**.

**On screen:** the edit frame's photo switches to an excavator as you type the type. After saving, the
CAT 323's page opens, *Available*.

| Time | Subtitle |
|---|---|
| 1:20–1:27 | A new excavator arrives |
| 1:27–1:35 | CAT 323 joins the fleet / and can be booked at once |

### 5. Site manager: site map, conflict, recommendation (1:35–2:20)

**Click path**
1. Log out → **Site manager**.
2. Side nav **Sites** → **North Ring Road**. Pause on the site map for a moment.
3. **Reserve equipment**. Start date **T+7**, End date **T+11**.
4. **Equipment** → search **CAT 320** → **CAT 320 Excavator** (marked *Unavailable for these dates*)
   → **Submit request**.
5. Hover slowly over the **Recommended** card and its reason line.
6. Next to **CAT 323 Excavator** → **Request this**.

**On screen:** the site page's map, *On site now*: **3 machines · 3 live · 0 offline**, moving inside
the site's work area. Then *Equipment unavailable*: "This equipment is reserved from **T-1** to
**T+9**" (12 to 22 Dec). Alternatives: **JCB 220X Excavator**, *Recommended*, with its reason: "Free
for the whole period, 0% used in the last 30 days, lowest cost, closest (15 km)", and **CAT 323
Excavator**. After *Request this*: "Request sent" and the reservations list.

![Site map](images/site-map.png)

![Reservation conflict](images/reservation-conflict.png)

| Time | Subtitle |
|---|---|
| 1:35–1:43 | Site manager: the site's own live map, / just the machines on this site |
| 1:43–1:50 | An excavator for next week: / first choice, the CAT 320 |
| 1:50–1:58 | Conflict: it's already booked. / The app names the overlapping booking. |
| 1:58–2:10 | Smart recommendation: free all week, / barely used, cheapest and closest |
| 2:10–2:20 | Every suggestion is free for those dates. / One click requests the new CAT 323. |

### 6. Fleet manager: approvals and the calendar (2:20–2:58)

**Click path**
1. Log out → **Fleet manager**. Side nav **Reservations** (the *Pending* tab opens).
2. On **CAT 323 Excavator**, North Ring Road, T+7–T+11 → **Approve**.
3. On the seeded **CAT 320 Excavator**, North Ring Road, T+7–T+11 → **Approve**. The inbox explains
   the conflict. Then **hold Reject**.
4. Side nav **Calendar** (it opens on this week: hover over today's orange **Service** blocks for the
   Volvo EC220E and CAT D8), then **View** → **Month** and hover over the CAT 323 booking.

**On screen:** after the first approval, the CAT 323 leaves the *Pending* list. The CAT 320 approval
fails with "Equipment is already booked or in maintenance for this period" and lists **Booking at
North Ring Road, 12–22 Dec (approved)**. On the calendar, today's two automatic revisions show as **Service**
blocks (Volvo EC220E, CAT D8), and the month view shows the CAT 323 at North Ring Road from T+7 to T+11.

![Approval conflict in the inbox](images/approvals-conflict.png)

| Time | Subtitle |
|---|---|
| 2:20–2:27 | Fleet manager: the approvals inbox |
| 2:27–2:35 | Approving re-checks the fleet: / the CAT 323 is approved |
| 2:35–2:47 | An older CAT 320 request now conflicts. / The inbox shows why, so it's rejected. |
| 2:47–2:58 | The booking is on the calendar, next to / the maintenance, automatic revisions included |

### 7. Operator: safety check and auto-block (2:58–3:30)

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
| 2:58–3:05 | Operator: today's machines and their checks |
| 3:05–3:13 | Safety check on the CAT 950M loader. / Critical answers need a one-second hold. |
| 3:13–3:21 | The brakes fail: / "Do not operate this machine" |
| 3:21–3:30 | Submitting records a critical defect / and blocks the loader |

### 8. Mechanic: repair with parts and labour (3:30–4:15)

**Click path**
1. Log out → **Mechanic** (lands on **Maintenance**). *Open defects* lists the CAT 950M Loader. Glance
   at the two **Auto** revisions in *Planned*.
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
| 3:30–3:38 | Mechanic: the new defect is waiting, / next to the automatic revisions |
| 3:38–3:47 | Plan the repair, then start it. / The loader is now in the workshop. |
| 3:47–3:57 | Log parts and labour: / 2 brake pad sets, 3 hours, 1.150 RON |
| 3:57–4:15 | Complete: the defect is resolved / and the loader is available again |

![Maintenance board after the repair](images/maintenance-board.png)

### 9. Fleet manager: costs against budget (4:15–4:45)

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

### 10. Wrap-up (4:45–5:00)

**Screen:** the live map once more (A1 Highway Section 4), then the closing card with the team names.

| Time | Subtitle |
|---|---|
| 4:45–4:52 | Live map. Predicted services. / Recommendations that explain themselves. |
| 4:52–5:00 | No double bookings, broken machines blocked, / every cost visible the day it happens |

---

## If something goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| The map's machines don't move | The simulator isn't running, or it started before the reseed | Restart `python -m scripts.gps_simulator` |
| The Hitachi ZX210 isn't on the road | Its transfer is dated the seed's day; it reached North Ring Road already, or you seeded on another day | Restart the simulator: the drive starts again from the depot |
| The sign-in page has no *Demo accounts* buttons | You're on the production build | Use dev mode (`npm start`), or type the demo email and password |
| A button does nothing on click | It's a hold-to-confirm button (a hint appears) | Hold it for a second |
| CAT 320 doesn't conflict | Dates outside T-1…T+9, or seeded on another day | Check the dates, reseed today |
| CAT 323 isn't among the alternatives | It wasn't saved with type `excavator` | Edit its type, or reseed and redo scene 4 |
| Pipera doesn't reach 141% | The repair was planned on another day than the loader's booking | Reseed and record on one day |
| Any scene fails mid-take | Data left over from a previous take | Stop the simulator, `seed.py --reset`, restart it, start again from scene 2 |
| No *Auto* revisions on the board | The backend was not restarted since a previous day, or the revisions were already started | Restart the backend (it plans due revisions on startup), or reseed |

---

## Seed data per scene

From a fresh `python seed.py --reset`. The seed moves every date by the days between its reference day
and the day it runs, so the offsets from `T` always hold.

| Scene | Seed records | Expected result |
|---|---|---|
| Dashboard and map | 30 machines; the Volvo EC220E has an open critical defect; the Hitachi ZX210 has an approved transfer dated `T` from the Main depot to North Ring Road | 12 available, 15 on sites, 1 in the workshop (Volvo L120H), 1 defective, 1 retired. 29 machines on the map, 1 offline (JCB 3CX). The fleet manager's bell has 4 notifications. |
| Predictive maintenance | The Volvo EC220E (engine hours reached) and the CAT D8 (103 days overdue) are due | The backend plans an automatic revision for each on startup and notifies the team: two *Revision planned* and two *Service due* notifications. The forecast lists both as *Due now*, then the Komatsu D65 (T+10). |
| Site map | Komatsu PC290, Volvo L90H and CAT 320 at North Ring Road | *On site now*: 3 machines, 3 live, 0 offline. |
| Request → conflict | CAT 320 approved at North Ring Road T-1…T+9 | A request for T+7…T+11 conflicts. Alternatives: JCB 220X (recommended: free for the whole period, 0% used in the last 30 days, lowest cost, closest, 15 km) and the new CAT 323. Hitachi ZX210 and Komatsu PC210 are booked over those dates; the Volvo EC220E is defective. |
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
