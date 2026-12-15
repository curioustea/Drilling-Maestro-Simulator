# Drilling Maestro — Game Design Case Study

[Русская версия](DESIGN_CASE_STUDY.ru.md) · [Play the simulator](https://curioustea.github.io/Drilling-Maestro-Simulator/) · [Project overview](../README.md)

**Version reviewed:** 0.4.0-beta.1 · Systems simulation · 2D, single-player

## Concept and audience

Drilling Maestro turns directional oil and gas well construction into a game about planning, interpreting imperfect information and managing competing constraints. The player's objective is to land a well inside the assigned formation, drill the required productive interval (or recover core in an exploration well), and manage costs and complications.

The intended audience includes players interested in engineering and complex management/simulation games, as well as people who know drilling but want to explore it in an interactive setting. The game is designed for both groups; accessibility for novices remains a hypothesis to validate with real participants.

**My role:** as a drilling and well construction engineer, I define the gameplay rules, engineering assumptions, scenario requirements and player feedback, review implementation behaviour and refine decisions through play and regression checks. Generative AI assists with code, tests, interface implementation and documentation. The five examples below focus on design reasoning, not authorship of every line of implementation.

## Core loop and design goals

```mermaid
flowchart LR
    A[Read assignment and forecast] --> B[Choose trajectory and drilling settings]
    B --> C[Drill and monitor]
    C --> D{Conditions or risk change?}
    D -- Yes --> E[Adjust settings or perform operation]
    E --> C
    D -- Continue --> F[Reach target and drill planned interval]
    F --> G[Review score, costs and advice]
    G --> H[Retry or choose another assignment]
```

The player should understand *why* a well succeeds or fails. Faster drilling alone is not success: drilling parameters, trajectory, equipment, uncertainty, time, budget and productive footage interact. Difficulty comes primarily from different scenario conditions, rather than multiplying a global penalty.

The alternatives described below include historical approaches and plausible design alternatives used to explain the trade-offs; they are not all claimed to have been separately implemented or playtested.

## 1. Geological uncertainty that can be reasoned about

**Problem.** If the player knows every exact pressure threshold, geology becomes a lookup table. If all information is hidden or continually rerolled, complications feel arbitrary.

**Alternatives.** Display exact safe limits; reveal conditions only through trial and error; or give a stable forecast with uncertainty and observable responses.

**Decision and rationale.** Use the third approach. A project exposes predicted formation pressures and confidence, while actual conditions are sampled once for that well. The player can prepare before entering a challenging interval, monitor gauges and adjust when the actual response differs. Repeating an assignment keeps the same underlying scenario, so improvement comes from decisions rather than an easier random draw.

**Implementation.** Six regional fields have different target geometry, rock conditions and pressure profiles. Difficulty rises from a relatively approachable scenario to thin targets, more demanding trajectories and greater pressure uncertainty. The forecast remains separate from actual conditions; indicators and diagnostics reveal consequences.

![Assignment with geological target, trajectory constraints and forecast](screenshots/assignment-en.png)

*The assignment provides a target, geometry and forecast before drilling. It is a planning tool, not a list of all hidden operating limits.*

**Evidence.** Regression tests confirm reproducible geological realization, fixed forecasts, continuous pressure trends across 200 generated deep wells, and compatible simulated mud-density windows across 500 reef scenario seeds. These checks establish model consistency, not real-world calibration or novice comprehension. [Geology tests](../tests/geology.test.ts) · [pressure tests](../tests/deepFields.test.ts) · [reef tests](../tests/eastSiberia.test.ts).

**Next validation.** Ask players to explain the difference between predicted pressure and observed risk before and after entering a new interval.

## 2. Make equipment, efficiency and risk one system

**Problem.** If more weight on bit or expensive equipment simply produces faster drilling, the optimal strategy is obvious. Conversely, a complication caused by an invisible cumulative penalty can feel unfair. An early iteration also allowed long slide exposure above the target to trigger an instant sticking event on entry into a permeable bed.

**Alternatives.** Retain scalar penalties and direct upgrades; implement a full engineering simulator; or preserve the relationships that matter to the player using tractable approximations.

**Decision and rationale.** Use the third approach. More aggressive settings can improve penetration, but they interact with load transfer, torque, wear and mud conditions. A player can buy equipment, change the steering mode, accept a slower interval, or pay for a trip. Each choice has a measurable cost and a context in which it is useful.

**Implementation.** Drill-string resistance depends on the geometry of the drilled path rather than only the total bend. Rotation improves load transfer but requires torque; friction, mud type and equipment affect the result. Purchasing a rotary steerable system does not install it automatically: a trip has time and cost. Sticking risk accumulates from the relevant local conditions, can be seen before a failure, and the player can take preventive action or accept the risk.

**Decision loop:**

```mermaid
flowchart TD
    A[Steering and drilling settings] --> B[Rate of penetration and load transfer]
    B --> C[Progress, wear and time cost]
    A --> D[Pressure and sticking risk]
    D --> E[Warning or complication]
    E --> F[Change settings, rotate, trip or recover]
    F --> A
    C --> G[Budget and assignment outcome]
    E --> G
```

![Contextual complication feedback highlights the relevant flow and status indicators](screenshots/complication-en.png)

**Evidence.** Tests confirm that rotating improves axial transfer while requiring wall torque, longer horizontal intervals increase resistance, and changing mud type has a modeled effect. Sticking no longer appears instantly solely because the preceding slide was long; risk grows gradually in the relevant conditions and rotation reduces it. [Resistance tests](../tests/resistanceModel.test.ts) · [complication tests](../tests/complications.test.ts).

**Next validation.** Observe whether players can explain the trade-off in their own words and whether they choose equipment for a reason rather than always choosing the most expensive option.

## 3. Information hierarchy instead of a simplified control panel

**Problem.** The real task involves many indicators, controls and warnings. A small number of simplified controls would remove meaningful decisions, but presenting everything with equal emphasis overloads the screen. Changing numerical values and modal windows also disrupted the original layout and flow.

**Alternatives.** Hide advanced controls; distribute each subsystem across separate pages; or keep the industrial console with a consistent hierarchy and contextual detail.

**Decision and rationale.** Preserve the unified console. Make the current objective, trend and abnormal states prominent, while keeping the most relevant controls available. Use scale-dependent views rather than a separate minigame for steering.

**Implementation.** The main view shows the geological section, the predicted trajectory and actual section scales. Zooming towards the target or into the reservoir supports a different decision at each stage; pressure, return flow, load/torque indicators and context-sensitive operations remain nearby. Numeric readouts have fixed positions; modal tasks pause the simulation.

![Geosteering with forecast path, formation boundaries and live controls](screenshots/geosteering-en.png)

**Evidence.** Visual and browser checks covered the main menu, console and dialogs at 1366×768 and 1920×1080, including stable readout positions, context-card placement, section scales and consistent geometry. Tests also verify that operations such as saving, report viewing and project replacement preserve the expected game state. [UI model tests](../tests/uiModel.test.ts) · [guided-demo tests](../tests/guided-demo.test.ts) · [browser smoke tests](../tests/menu-smoke.cjs).

**Next validation.** Use a first-session task to see whether players find the right indicator before changing a drilling setting, and record where they search unsuccessfully.

## 4. Teach the actual game without risking a saved well

**Problem.** Reading a reference manual before playing creates a high entry barrier. The initial trial entry provided a real well but did not guide players through the most important relationships. Rapid automated sections made some changes in readings easy to miss.

**Alternatives.** A text-only help screen; a scripted tutorial with unrelated controls; or a guided session built from the normal game systems.

**Decision and rationale.** Use an isolated guided session with the real controls. The player learns by making a change, observing the response and understanding how that affects the objective. Keep technical help available for those who want deeper explanations.

**Implementation.** The demo presents contextual cards beside the active block, dims irrelevant areas, slows important changes, highlights the affected readings and allows pauses or skipped waiting. It introduces drilling, steering, complication previews and the report. The final section lets players change the steering target while drilling, and the resulting trajectory is evaluated by the normal scoring rules. The trial does not overwrite the main save.

![Quick demo available from the main menu](screenshots/main-menu-en.png)

**Evidence.** A development check of the selected rock transition recorded penetration falling from 21.6 to 18.4 m/h at an unchanged load setting: this was used to make the visible feedback clear in the lesson. Automated guided runs checked both complication previews, adjustable angle, report walkthrough, cancellation/restart and preservation of the main save. The recorded automated duration is not a human completion-time measurement. [Help and learning design](HELP_AND_LOCALIZATION.md) · [guided-demo tests](../tests/guided-demo.test.ts) · [save lifecycle checks](../tests/compiled-session.test.cjs).

**Next validation.** Measure where first-time players pause, skip, misinterpret a reading or need help; ask them to drill independently after the tutorial.

## 5. Reward the quality of the assignment, not simply activity

**Problem.** Scoring by total drilled distance or completion time would reward leaving the target or ignoring operational risk. It would also treat a development well and an exploration well as if they had the same purpose.

**Alternatives.** Binary success/failure; a single speed or cost score; or separate, visible criteria reflecting the actual assignment.

**Decision and rationale.** Use a transparent score out of 100, coupled with a report of what actually happened. The player can compare the result against their original goal and isolate a decision to change next time.

**Implementation.** For a development well:

| Criterion | Maximum score |
| --- | ---: |
| Hitting the geological target | 25 |
| Landing inclination and direction | 15 |
| Footage in the productive interval | 35 |
| Budget and incident management | 25 |
| **Total** | **100** |

Exploration replaces the productive-footage criterion with coring coverage, recovery and sample quality; landing includes the required approach and profile. An early finish freezes the run and awards only achieved criteria. The report includes the plotted trajectory, expenses, mode shares and actionable advice based on recorded events. The same assignment can be retried.

![Example completed well report with score breakdown](screenshots/report-en.png)

**Evidence.** Tests confirm that drilling outside the designated productive bed earns no credit, exploration does not complete by accumulating horizontal footage, and costs reconcile without double-counting tripping. The guided browser run reaches a scored report using scripted test inputs; this is not a measured success rate of real users. [Assignment tests](../tests/wellProject.test.ts) · [reporting tests](../tests/reporting.test.ts) · [scenario tests](../tests/geology.test.ts).

**Next validation.** Ask players to interpret their score and propose one change for a repeat attempt; observe whether the report leads to a specific, justified decision.

## Development and current evidence

The project evolved through a playable prototype, more detailed interaction between drilling systems, revised geological scenarios, and interface and tutorial iterations. I used actual playthrough observations, targeted regression cases and checks of generated scenarios to refine the rules and feedback. For version 0.4.0-beta.1, TypeScript validation, 195 automated tests, the production build and both English/Russian browser scenarios passed. The hosted web version is available to play. [Validation record](README.md#validation).

These are functional and simulation-consistency checks. They do not establish player retention, engagement, learning effectiveness, or a claim of engineering-grade accuracy. Usability and perceived fairness are questions for the next external participant sessions. Engineering models are approximations used for the game, not operational guidance for an actual well.

[Play Drilling Maestro](https://curioustea.github.io/Drilling-Maestro-Simulator/) · [Screenshots](screenshots/README.md) · [Development history](CHANGELOG.md)
