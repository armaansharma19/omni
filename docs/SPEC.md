# Omni: master specification


## Status and decisions

Every open question in the original brief has an answer here. You approved the five defaults below on Dec 29, 2026 by asking to start building, and version 1 follows them.

| Decision | Choice | Your call |
| --- | --- | --- |
| Who can use it | Only you. Sign-ups stay closed, but the database supports more people later | Approved |
| Database and login | Supabase free plan, email and password | Approved |
| What the Levels tab shows | Personal records and estimated one-rep max milestones per lift | Approved |
| Planned lighter weeks | On for intermediate and advanced, off for beginners, always switchable | Approved |
| Exercise pictures | Our own simple muscle drawings, no photos or animations in version 1 | Approved |

### Confirmed by you

- The app is called Omni. Programs are generated automatically and stay fully editable.
- Changes to progression or recovery are proposals you approve or reject.
- Both generated and imported programs are supported.
- The app is hosted on GitHub Pages and installed on the iPhone home screen.
- The app has a login and saves user data in a database.
- The specification is finished before building starts.

Everything else in this document is a proposal until you approve it.

## Product scope

Version 1 covers the full loop: set up, generate, train, review, adjust. Features that need outside data or clinical review come later.

| Area | Version 1 | Later |
| --- | --- | --- |
| Programs | Generate, edit, build by hand, duplicate, one active program | Import from a file, share, several active programs |
| Block length | 4 to 8 weeks | Longer multi-block plans |
| Exercises | Built-in library plus your own custom exercises | Animations, custom muscle groups |
| Training | Offline logging, rest timer while the app is open, exercise swaps | Lock-screen rest alerts |
| Adaptation | Weight, rep, volume and lighter-week proposals | Tuning volume to your individual response |
| Injuries | Profile, screening, cautions, alternatives, pain reports | Rehab education, after clinical review |
| Body and habits | Weight, body-fat estimate, weigh-in and workout calendars, steps typed by hand | Step import from an Apple Health export |
| Account | Login, sync across devices, export and import of your data | Open sign-ups, password-reset email service |

Two iPhone limits shape this list. A web app can’t read Apple Health, and it can’t reliably alert you once the phone is locked without a separate notification service.

## Architecture

The app is an installable web app that does all its thinking on the phone. The cloud handles login and keeps a synced copy of your data.

*Diagram: The phone does the work; the cloud keeps a private copy (App architecture: phone, hosting and cloud)*

On your iPhone\
Supabase, in the cloud\
App screens · Dashboard, program, workout, injuries\
Training engine · Builds programs, screens · injuries, proposes edits\
Exercise library · 897 exercises, 150 · fully tagged\
Phone database · Every set is saved here first, so logging works offline\
GitHub Pages · Delivers the app files. · Holds no personal data.\
Login · Email and password\
Cloud database · Opens only your rows\
sync

| Part | Choice | Why |
| --- | --- | --- |
| App | React and TypeScript, installed from Safari with Add to Home Screen | GitHub Pages only serves files, so React Native and a Node.js server don’t fit |
| Training engine | A separate TypeScript module with no screens or network inside | Can be tested on its own and changed safely |
| Phone storage | IndexedDB, the browser’s built-in database | Works offline |
| Login and cloud data | Supabase, which provides PostgreSQL and login | Keeps the brief’s database choice without running a server |
| Publishing | Tests run on every change, then GitHub publishes the site | A failing test never reaches your phone |

### Limits to accept

- On GitHub’s free plan, the code must be public. Your data is never in it.
- Supabase’s publishable key is [designed to be visible in an app](https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/getting-started/api-keys.mdx). The secret key never goes in the code.
- Free Supabase projects [can pause after about a week of low activity](https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/platform/free-project-pausing.mdx). A warning email comes first, you can restore the project, and logging on the phone keeps working meanwhile.
- Free projects [have no downloadable backups](https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/deployment/going-into-prod.mdx), so the app has its own export button.
- Supabase’s built-in email [only reaches members of your project’s organization](https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/auth/auth-smtp.mdx). Opening sign-ups needs a separate email service.

## Questionnaire

Setup asks 13 short questions. The profile questions are asked once and reused; the program questions repeat for each new program, with last time’s answers filled in.

### Profile, asked once

| Question | Options | What it changes |
| --- | --- | --- |
| Your age, body weight and units | Number, kg or lb | Body weight starts your weight log; pull-ups and dips log only added weight. Age must be 18 or over; 60 and over starts one rep further from failure |
| Health check | Chest pain, fainting, heart condition, recent surgery, pregnancy, or none | Any yes shows advice to speak to a doctor before starting |
| How long have you trained consistently? | Under 6 months, 6 months to 3 years, over 3 years | Suggests beginner, intermediate or advanced, which you can change |
| What equipment do you have? | Full gym, home gym, dumbbells only, bodyweight only, or a custom list with your smallest weight jumps | Filters exercises and sets the size of weight increases |
| Any injuries or movements to avoid? | None, or add an injury | Feeds injury screening |
| Recent sets on your main lifts | Weight, reps and reps left, or skip | Sets starting weights |

### Program, asked each time

| Question | Options | What it changes |
| --- | --- | --- |
| Would you like to keep these selections from last time? | Deload on or off, lifting experience | Final week of the block, volume, exercise difficulty |
| Which muscles should get more or less focus? | Less, normal or more, for each of 12 muscles | Weekly set targets |
| How do you prefer your rep ranges to update each week? | No preference, static, linear, reverse linear, undulating | Rep targets by week |
| How much time would you like to budget per session? | Up to 20, 20 to 40, 40 to 60, 60 to 90, 90 to 120 minutes | Sets per session, rest, supersets |
| How do you prefer to structure your training? | No preference, full body, upper/lower, push/pull/hinge/squat, push/pull/legs + accessories | Which muscles share a day |
| How many times per week would you like to train? | 1 to 6 | Sessions per week and set distribution |
| What is your primary goal? | Muscle hypertrophy, muscle strength, both | Rep ranges, rest, effort, exercise choice |

The 12 muscles with their own targets are chest, lats, upper back, quads, hamstrings, glutes, side delts, rear delts, biceps, triceps, calves and abs. Front delts, traps, forearms, lower back, adductors and abductors are tracked but have no target, because pressing, pulling, squatting and hinging already train them.

## Training engine

The engine is a set of fixed rules: the same answers always produce the same program, and every choice comes with a reason you can read. All numbers below live in one settings file, so they can change without rewriting code. They are starting points informed by the studies under Evidence, not physiological limits.

### Order of work

1. Read the profile, equipment and injuries.
2. Choose the split.
3. Set weekly sets for each muscle.
4. Trim those sets to fit the available time.
5. Remove exercises that injuries or equipment rule out.
6. Pick exercises for each day.
7. Assign sets, reps, effort, rest and starting weight.
8. Check the finished program, then show it for editing.

### Split

When total volume is equal, split and full-body routines give similar results ([Ramos-Campo 2024](https://doi.org/10.1519/JSC.0000000000004774)), so your preference wins. With no preference:

| Days per week | Split |
| --- | --- |
| 1 to 3 | Full body |
| 4 | Upper, lower, upper, lower |
| 5 | Upper, lower, push, pull, legs |
| 6 | Push, pull, legs, twice |

Sessions run as a queue: the next workout is always the next in order, whatever the weekday. A split that trains a target muscle less than once a week triggers a warning and a suggested alternative.

### Weekly sets per muscle

| Experience | Larger muscles | Smaller muscles |
| --- | --- | --- |
| Beginner | 8 | 6 |
| Intermediate | 12 | 8 |
| Advanced | 16 | 11 |

Larger muscles are chest, lats, upper back, quads, hamstrings and glutes.

- **Counting:** a set counts as 1 for the main muscle and 0.5 for each helper. This half-credit method had the strongest support in a review of 67 studies ([Pelland 2026](https://doi.org/10.1007/s40279-025-02344-w)).
- **Focus:** less is × 0.6, normal × 1, more × 1.4, up to 22 sets a week.
- **Goal:** hypertrophy uses the full target, both uses 90%, strength uses 75%.
- **Per session:** no more than 10 counted sets for one muscle; the rest moves to another day.
- **Your history wins:** the first week never exceeds 120% of your recent weekly average, when the app has one.

### Fitting the time

The engine adds up warm-up, setup, ramp-up sets, working sets and rest, then keeps the total under the top of your chosen range.

| Session length | Working sets, hypertrophy | Working sets, strength |
| --- | --- | --- |
| Up to 20 min | 6 | 3 |
| 20 to 40 min | 18 | 12 |
| 40 to 60 min | 21 | 18 |
| 60 to 90 min | 30 | 30 |
| 90 to 120 min | 30 | 30 |

Sessions up to 40 minutes assume supersets of exercises that don’t compete, with rest cut to 60 seconds. Main strength lifts keep their full rest. Thirty sets is the ceiling for any session.

Time often decides the program. Full intermediate targets take about 82 working sets a week: four 60-minute sessions hold 84, but two hold only 42. When sets don’t fit, the engine trims in this order:

1. Low-focus muscles, down to 4 counted sets.
2. Normal-focus muscles, evenly, down to 4 counted sets.
3. High-focus muscles, last.

It then tells you which targets were cut and how much time or how many days would restore them.

### Choosing exercises

Exercises that fail the equipment, injury or difficulty filters are removed. The rest are scored, and the highest score wins:

- How much unmet weekly volume it covers, weighted by focus.
- Bonus for exercises you marked as favorites.
- Penalty for repeating a movement pattern in the same session.
- Penalty for long setup when time is short.

Ties are settled by exercise ID, so results never vary. Compound lifts go first, then isolation work; a high-focus muscle can move up the order.

### Reps, effort and rest

| Goal | Main lifts | Other compounds | Isolation | Rest |
| --- | --- | --- | --- | --- |
| Hypertrophy | 6 to 10 | 8 to 12 | 10 to 15 | 2 min compound, 90 s isolation |
| Strength | 3 to 5 | 5 to 8 | 8 to 12 | 3 min main lifts, 90 s isolation |
| Both | 4 to 6 | 6 to 10 | 10 to 15 | 3 min main lifts, 90 s isolation |

- **Effort:** hypertrophy blocks start with about 3 reps left and finish with 1. Strength blocks stay at 2 to 3. Beginners never go below 2.
- **Why it differs by goal:** muscle growth improved closer to failure, while strength gains were similar across a wide range ([Robinson 2024](https://doi.org/10.1007/s40279-024-02069-2)).

### Weekly rep pattern

| Choice | What happens |
| --- | --- |
| Static | Same rep range every week |
| Linear | Moves from the top of the range to the bottom as weight rises |
| Reverse linear | Moves from the bottom of the range to the top as weight falls |
| Undulating | Alternates a heavier, lower-rep week with a lighter, higher-rep week |
| No preference | Static for hypertrophy. For strength or both, linear for beginners and undulating for everyone else |

Undulating plans beat linear ones for strength in trained lifters, with no difference in beginners or in muscle growth ([Moesgaard 2022](https://doi.org/10.1007/s40279-021-01636-1)). The 2026 ACSM review found periodization had no consistent effect ([Currier 2026](https://doi.org/10.1249/MSS.0000000000003897)), so this choice is mostly preference.

### Starting weights

With a recent set on record, the app estimates a one-rep max and works back to the target reps:

```latex
1RM = w \times \left(1 + \frac{reps + reps\ left}{30}\right)
```

The result is rounded down to a weight you can load. Sets of more than 12 total reps are marked as low confidence. With no record, the first session is a guided search: you add weight until a set at the target reps leaves about 3 in reserve. The app never guesses a load from age or body weight.

### Final checks

A program is saved only after checking muscle coverage, weekly sets, session time, duplicate exercises, equipment, injuries and spacing between sessions. Your own edits run through the same checks; they produce warnings, not blocks, except where a clinician’s restriction applies.

## Progression and recovery

The app never changes an active program on its own. Approving a program approves its planned weekly rep pattern; anything beyond that arrives as a proposal with a reason, and you approve or reject it. A rejected proposal stays quiet for that exercise until two more sessions are logged.

### When weight goes up

1. Every working set reaches the top of its rep range.
2. You reported at least the planned number of reps left.
3. No pain was reported on that exercise.

The proposal is the smallest jump your equipment allows, normally 2.5 kg for upper-body barbell lifts and 5 kg for lower-body ones. If that jump is more than 10% of the current weight, common with light dumbbells, the app proposes up to 5 extra reps first. Adding reps and adding weight both worked over 8 weeks in trained lifters ([Plotkin 2022](https://doi.org/10.7717/peerj.14142)).

Worked example: 60 kg for 12, 12, 12 with 2 reps left, in an 8 to 12 range. The app proposes 62.5 kg starting from 8 reps. A calendar week passing is never a reason to add weight.

### When something needs attention

| Signal | How the app detects it | What it proposes |
| --- | --- | --- |
| Stalled lift | No better top set or average over 5 sessions at the planned effort. One extra rep is about 2.5% of a max, so fewer sessions can mistake slow progress for a stall | In order: drop 10% and rebuild, change rep range, swap the exercise. Adds sets only if that muscle is below target |
| Poor recovery | Two of these within 10 days: main lifts down 3% or more, recovery rated 2 or lower out of 5 in two of three sessions, sets ending 2 or more reps short | A lighter week now |
| Low attendance | Under 70% of planned sessions for 3 weeks | A program with fewer days, same priorities |
| Pain | Any pain report | See injury screening |

Recovery is one question before each workout: how recovered do you feel, 1 to 5. It can be skipped. People misjudge reps left by about one on average ([Halperin 2022](https://doi.org/10.1007/s40279-021-01559-x)), so one odd session never triggers a proposal.

### Lighter weeks

The default block is 6 weeks, adjustable from 4 to 8. With deloads on, the final week uses half the sets, 10% less weight and about 4 reps left.

The evidence for planned deloads is thin, so the app presents them as a recovery choice, not a growth booster. A full week off mid-program made no difference to muscle growth and slightly reduced strength gains ([Coleman 2024](https://doi.org/10.7717/peerj.16777)). Reducing sets instead of stopping did not hurt progress in beginners ([Pancar 2026](https://doi.org/10.1038/s41598-026-40612-5)). That is why the app reduces training and never prescribes a week off.

### Missed workouts

| Time since last session | What happens |
| --- | --- |
| Up to 10 days | Continue with the next workout |
| 11 to 21 days | Proposes 5% less weight for the first session back |
| 22 days to 8 weeks | Proposes 15% less weight and three quarters of the sets for one week |
| Over 8 weeks | Finds starting weights again and restarts the block |

After a 10-week break, previously trained size and strength came back quickly ([Halonen 2024](https://doi.org/10.1111/sms.14739)), so the app rebuilds without treating a break as failure.

## Injury screening

Screening matches what you report against what each exercise demands. It never diagnoses, and it never calls an exercise safe. The thresholds below are cautious design choices; a physiotherapist should review them before anyone but you uses the app.

### What you record

- Body part and side, start date, and whether it is ongoing or recovered.
- Pain from 0 to 10, as you rate it.
- Movements that hurt, picked from a list such as overhead pressing, deep knee bend, loaded spinal bending or gripping hard.
- Source: something you noticed, or a condition diagnosed by a clinician.
- Restrictions from a doctor or physiotherapist, stored separately and always ranked first.

### How an exercise is rated

The strictest matching row applies.

| Result | When | What the app does |
| --- | --- | --- |
| Restricted | It matches a clinician’s restriction | Leaves it out. It returns only when you edit the restriction |
| Avoid for now | It uses a movement you said hurts, at pain 4 or higher | Leaves it out and offers alternatives. You can override after reading the reason |
| Caution | It uses a painful movement at pain 1 to 3, or puts high demand on the injured area | Keeps it, explains the concern and offers alternatives |
| No match found | Nothing you reported matches | Shows no flag, and never the word safe |

Using an injured joint is never enough to remove an exercise. At most, it earns a caution.

### Example: shoulder pain when pressing overhead, 5 out of 10

| Exercise | Result | Reason |
| --- | --- | --- |
| Barbell shoulder press | Avoid for now | Loaded overhead pressing, the movement you reported |
| Lateral raise | Caution | High demand on the shoulder, but not overhead |
| Bench press | Caution | High demand on the shoulder, but not overhead |
| Biceps curl | No match found | Low shoulder demand |

Each flag shows the reason, the movement involved, up to three alternatives for the same muscle without that movement, and whether to seek an assessment.

### Pain during a workout

1. You tap Pain, choose the area and rate it.
2. At 4 or higher, or if it is sharp or getting worse, the app advises stopping that exercise for the day.
3. At 1 to 3, it offers less weight, a shorter range or a swap.
4. The report is saved and related exercises are screened again.
5. Any program change arrives as a proposal.

Research on chronic pain found some pain during therapeutic exercise need not prevent a good outcome ([Smith 2017](https://doi.org/10.1136/bjsports-2016-097383)). Those were managed programs, so the app stays more cautious.

### Coming back

When you mark an injury recovered, or log two pain-free weeks, the app offers each paused exercise at half its previous weight. You approve each one. Clinician restrictions never expire by themselves.

### When to stop and get help

The app stops the workout flow and advises prompt medical care for chest pain, fainting, new numbness or weakness, loss of bladder or bowel control, a visible deformity, being unable to bear weight, or a hot, swollen joint or calf.

## Exercise database

[Free Exercise DB](https://github.com/yuhonas/free-exercise-db) is the single source for version 1. It holds 897 exercises, 622 of them strength or powerlifting, with muscles, equipment, difficulty and instructions. 741 of them ship inside the app, leaving out most stretching and cardio entries, so lookups work offline.

- **Text is public domain; photos are not cleared.** The project warns against assuming its images are public domain, so none are used.
- **One source is enough.** Free Exercise DB is adapted from the wrkout repository, so merging the two would mostly create duplicates.
- **The brief’s RepDB entry pairs two things.** Its GitHub link opens the wrkout repository, which does not mention RepDB. The RepDB website, ExerciseDB and Kinetic are not checked and not needed for version 1.

### What we add by hand

169 common lifts have full tags, and only tagged exercises can be chosen by the generator. The rest stay searchable for manual use, marked as not screened for injuries.

| Field | Why it is needed |
| --- | --- |
| Main and helper muscles, including front, side and rear delts | The source lists only shoulders, so side and rear delt sets can’t be counted |
| Movement pattern: squat, hinge, horizontal and vertical push and pull, lunge, isolation | Balances each session and finds substitutes |
| Demand on each joint, from 0 to 3 | Drives injury cautions |
| Movement tags such as overhead, deep knee bend, loaded spinal bending | Matches the movements you say hurt |
| Setup time and smallest weight jump | Session timing and progression |
| Rep range that suits the lift | Stops five-rep lateral raises |
| Reviewed by and review date (not in version 1) | Shows which tags have been checked |

Custom exercises ask for the main muscle, equipment and movement tags. Without tags they can be logged, but they aren’t screened.

## Database

The same tables exist on the phone and in the cloud. Every row carries an ID created on the phone, its owner, when it was last changed, and a deleted marker.

| Table | Holds |
| --- | --- |
| profiles | Birth year, units, experience, equipment, smallest weight jumps, preferences |
| injuries | Body part, side, status, pain rating, painful movements, source |
| restrictions | Clinician restrictions, linked to an injury when there is one |
| programs | The whole program as one record: questionnaire answers, days, exercises, sets, rep ranges, reasons, engine version, and whether it was generated or built by hand |
| exercise\_states | The approved working weight for each exercise. Weekly targets are worked out from it and the program |
| workouts | Start and end time, program day, recovery rating, notes |
| set\_logs | Exercise, set number, weight, reps, reps left, warm-up or working |
| recommendations | Type, reason, before and after, proposed, approved or rejected |
| pain\_reports | Exercise, body part, rating, action taken |
| body\_metrics | Date, weight, body-fat estimate and the method used |
| daily\_steps | Date and count |
| custom\_exercises | Your own exercises and their tags |

### Access and sync rules

- Each account can read and write only its own rows, enforced by the database itself.
- Changes wait in a queue on the phone and upload when there is a connection.
- If two devices change the same row, the latest change wins. Logged sets are separate rows, so two devices never overwrite each other’s sets.
- Logging out clears the phone’s copy, after warning about anything not yet uploaded.
- You can export everything to a file, or delete the account and all its data.
- Storing the engine version with each program means an old program can always be explained by the rules that made it.

## Screens

The look follows your references: black and charcoal backgrounds, white type, rounded cards, rings and small charts. It is an original design, not a copy of MacroFactor’s screens. Every tap target is at least 44 points, and color is never the only signal.

### Dashboard

| Section | Shows |
| --- | --- |
| Weekly workouts | Three rings with done, remaining and target, plus an Active Program / All Workouts switch |
| Insights | Last 7 workouts by set count; body-weight trend for the last 7 days |
| Habits | 30-day calendars for weigh-ins and workouts, each with this week’s count |
| Body metrics | Last 7 weights; last 7 body-fat estimates, labelled as visual estimates |
| Muscle groups | Counted sets in the last 7 days and the trend, with See All |
| Exercises | Trend over the last 7 workouts and latest weight, with See All |
| General | Steps for the last 7 days |

The rings count different muscles trained, working sets completed and exercises completed this week, each against the plan. In All Workouts there is no plan to compare with, so the rings use your 4-week average as the target.

### Other screens

| Screen | What you can do there |
| --- | --- |
| Log in | Sign in, reset password; stays signed in |
| Setup | Answer one question per screen, go back, resume later |
| Program review | See the week, read why each exercise was chosen, then edit, reorder, swap or save |
| Workout | Start the next workout, see the full program and history |
| Live workout | Log weight, reps and reps left; see last time’s numbers; rest timer; swap; report pain |
| Workout summary | Sets by muscle, new records, any proposals |
| Proposals | Approve or reject each change, with the reason and before and after |
| Add button | Start a workout, log weight, body fat or steps, report an injury |
| Levels | Records and estimated one-rep max milestones per lift |
| Injuries | Add, update, pause or close an injury; see affected exercises |
| Exercise detail | Instructions, muscles, history, estimated max trend |
| More | Profile, equipment, injuries, programs, units, export and import, account |

Every screen has a designed empty state, an offline state and an error message that says what to do next. The dashboard starts useful on day one, before there is any history.

## Build order

Each step ends with something you can check. You can use the app on your phone from step 3.

1. **Exercise library.** Import the data and tag the common lifts. Done when every tagged lift passes a completeness check.
2. **Training engine.** Build the rules as a standalone module. Done when every mix of goal, experience, days, time and split either produces a valid program or explains why it can’t.
3. **Setup, program review and live workout.** Publish to GitHub Pages. Done when you can install it, generate a program and log a full workout in airplane mode.
4. **Progression and proposals.** Done when the 60 kg to 62.5 kg example works and nothing changes without approval.
5. **Injury screening.** Done when the shoulder example gives exactly the results in this document, and no screen uses the word safe.
6. **Dashboard and body metrics.** Done when every number matches the logged data.
7. **Login and sync.** Done when a second test account can’t read or change your data, and a workout logged offline appears on another device.

### What building needs from you

- A public GitHub repository, before step 3 can be published.
- A free Supabase project, before step 7. Share only its address and publishable key, never the secret key or database password.
- A physiotherapist’s review of the injury rules, before anyone else uses the app.

## Evidence

These findings come from article summaries retrieved from PubMed in December 2026. Most studies tested healthy adults, often young men, so they guide the defaults and don’t settle them.

| Study | Finding | Used for |
| --- | --- | --- |
| [Currier 2026](https://doi.org/10.1249/MSS.0000000000003897), ACSM position stand, 137 reviews | Strength favored loads of 80% of max or more, 2 to 3 sets and at least 2 sessions a week. Growth favored 10 or more sets a week | Volume, rep ranges, frequency |
| [Pelland 2026](https://doi.org/10.1007/s40279-025-02344-w), 67 studies | More weekly sets gave more growth and strength, with diminishing returns. Counting helper muscles as half a set fit best | Set counting, volume tiers |
| [Robinson 2024](https://doi.org/10.1007/s40279-024-02069-2) | Growth improved closer to failure; strength did not depend on it | Reps-left targets |
| [Schoenfeld 2017](https://doi.org/10.1519/JSC.0000000000002200), 21 studies | Growth was similar with light and heavy loads; max strength favored heavy | Rep ranges by goal |
| [Singer 2024](https://doi.org/10.3389/fspor.2024.1429789), 9 studies | A small growth benefit from resting over 60 seconds, with no clear gain past 90 | Rest times, supersets |
| [Ramos-Campo 2024](https://doi.org/10.1519/JSC.0000000000004774), 14 studies | Split and full-body routines matched when volume was equal | Letting preference choose the split |
| [Moesgaard 2022](https://doi.org/10.1007/s40279-021-01636-1), 35 studies | Undulating plans helped strength in trained lifters; growth was unaffected | Weekly rep pattern |
| [Plotkin 2022](https://doi.org/10.7717/peerj.14142), 43 people | Adding reps and adding weight both worked | Progression |
| [Halperin 2022](https://doi.org/10.1007/s40279-021-01559-x), 12 studies | People underestimate reps left by about one | Not reacting to single sessions |
| [Coleman 2024](https://doi.org/10.7717/peerj.16777), 39 people | A week off mid-program didn’t change growth and slightly lowered strength gains | Lighter weeks |
| [Pancar 2026](https://doi.org/10.1038/s41598-026-40612-5), 19 people | Cutting sets in two of eight weeks didn’t hinder gains | Lighter weeks |
| [Halonen 2024](https://doi.org/10.1111/sms.14739), 42 finishers | Size and strength returned quickly after a 10-week break | Missed workouts |
| [Smith 2017](https://doi.org/10.1136/bjsports-2016-097383), 7 trials | Some pain during therapeutic exercise didn’t prevent a good outcome | Caution level instead of a blanket ban |

### Our own choices, not study results

No study sets these exact numbers. They are cautious starting values to adjust once you have training data:

- Focus multipliers, the 10-set session cap and the 22-set weekly cap.
- The split of volume between larger and smaller muscles.
- Stall, recovery and attendance thresholds.
- Weight reductions after missed training.
- Pain thresholds and the half-weight return.
