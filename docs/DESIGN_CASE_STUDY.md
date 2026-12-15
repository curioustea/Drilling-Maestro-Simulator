# Drilling Maestro — Game Design Case Study

[Русская версия](DESIGN_CASE_STUDY.ru.md) · [Play the simulator](https://curioustea.github.io/Drilling-Maestro-Simulator/) · [Project overview](../README.md)

**Version:** 0.4.0-beta.2 · Systems simulation · 2D, single-player

## Concept and audience

Drilling Maestro turns directional oil and gas well construction into a game about planning, working with incomplete information and managing interrelated constraints. The player's objective is to reach the target formation, drill the productive interval (or recover core in an exploration well), manage complications and stay within budget.

The intended audience includes fans of complex simulations and engineering challenges, as well as people familiar with drilling who want to explore it in an interactive setting. Accessibility for newcomers is a design goal that needs to be tested with members of that audience.

**My contribution:** as a drilling and well construction engineer, I define the gameplay rules, engineering assumptions, scenario requirements and how information is presented to the player. I review how the implementation behaves and refine design decisions through playthroughs. Generative AI assists with code, tests, interface implementation and documentation. The sections below focus on design decisions and how their consequences were tested.

## Core loop and design principles

```mermaid
flowchart LR
    A[Read assignment and forecast] --> B[Choose trajectory and drilling settings]
    B --> C[Drill and monitor]
    C --> D{Conditions or risk change?}
    D -- Yes --> E[Adjust settings or perform operation]
    E --> C
    D -- Continue --> F[Reach target and complete the planned programme]
    F --> G[Review score, costs and advice]
    G --> H[Retry or choose another assignment]
```

The player should understand *why* a well succeeds or fails. Maximising the rate of penetration alone is not an optimal strategy: trajectory, drilling settings, equipment, uncertainty, time, budget and footage in the productive formation all influence one another. Difficulty comes primarily from differences in scenario conditions.

The sections below cover both previously used approaches and alternatives that help explain the reasoning behind the design decisions.

## 1. Manageable geological uncertainty

**Problem.** If exact allowable pressure limits are revealed in advance, geology becomes a lookup table. In real well construction, some degree of uncertainty remains even in well-studied areas. However, if random conditions are continually recalculated, complications feel arbitrary.

**Alternatives.** Display exact safe limits; reveal conditions only through trial and error; or provide a stable forecast that includes uncertainty, with observable responses to the actual conditions.

**Decision and rationale.** The third approach was chosen. The geological assignment shows predicted pressures and confidence levels, while actual conditions are generated once for each well. The player can prepare before entering a challenging interval, monitor readings and respond to deviations. Repeating the assignment reproduces the same conditions, allowing the player to improve the outcome through their own decisions.

**Implementation.** Six regional scenarios differ in target depth and geometry, rock properties, pressure conditions and operational difficulty. Forecasts are not replaced by actual values; the consequences of actual conditions become apparent through readings and diagnostics.

![Geological assignment with target parameters and forecast](screenshots/assignment-en.png)

*The assignment provides information for planning while preserving uncertainty about the actual geology.*

**Validation.** Regression tests confirm reproducible geological conditions, unchanged forecasts, continuous pressure profiles across 200 generated deep wells, and the existence of allowable drilling fluid densities within the model across 500 generated reef scenarios. [Geology](../tests/geology.test.ts) · [pressure tests](../tests/deepFields.test.ts) · [reef model](../tests/eastSiberia.test.ts).

**Further testing.** Assess how well players understand the uncertainty of the geological forecast, recognise deviations from expected conditions and adapt drilling settings in time.

## 2. Equipment, efficiency and risk as one system

**Problem.** If increasing weight on bit or purchasing more expensive equipment always speeds up drilling, an obvious dominant strategy emerges. Conversely, invisible cumulative penalties can feel unfair. In an early iteration, prolonged slide drilling above the productive formation could trigger immediate sticking upon entering a permeable reservoir.

**Alternatives.** Retain simplified coefficients and linear upgrades; implement a full engineering calculation model; or preserve the key relationships in an approximate model that the player can explore.

**Decision and rationale.** The third approach was chosen. Increasing weight on bit may improve the rate of penetration, but its effect is linked to load transfer, torque, wear and drilling fluid conditions. Purchasing equipment, changing operating settings, drilling more slowly or performing a trip should each have a cost and circumstances in which the choice makes sense.

**Implementation.** Drillstring resistance depends on the geometry of the drilled wellbore rather than only its cumulative tortuosity, as it did previously. Rotation improves axial load transfer but requires torque; drilling fluid type and the equipment configuration affect the result. Installing newly purchased equipment requires a trip, costing both time and money. Sticking risk accumulates under relevant local conditions; a warning allows the player to take preventive action or continue at risk.

```mermaid
flowchart TD
    A[Drilling settings and trajectory control] --> B[Rate of penetration and load transfer]
    B --> C[Footage, wear and time costs]
    A --> D[Pressures and sticking risk]
    D --> E[Warning or complication]
    E --> F[Change settings, rotate, trip or recover]
    F --> A
    C --> G[Budget and assignment completion]
    E --> G
```

![Example of feedback during a complication](screenshots/complication-en.png)

**Validation.** Tests confirm that rotation improves axial load transfer while increasing the required torque, and that a long horizontal interval increases resistance. The revised sticking model no longer triggers an immediate complication solely because of a preceding long slide: risk builds gradually under relevant conditions and decreases with rotation. [Resistance tests](../tests/resistanceModel.test.ts) · [complication tests](../tests/complications.test.ts).

**Further testing.** Observe whether players can explain the trade-off between drilling speed and risk, and whether they make reasoned equipment choices rather than automatically buying the most expensive option.

## 3. Information hierarchy instead of a simplified control panel

**Problem.** Monitoring many indicators and managing numerous parameters is part of the task itself. Oversimplifying the console removes meaningful decisions, while giving all interface elements the same visual priority makes information difficult to find.

**Alternatives.** Hide some controls; divide systems into separate screens; or retain a unified industrial-style console while establishing a visual hierarchy and adding contextual views.

**Decision and rationale.** The unified console was retained. The current objective, key readings, trends and hazardous conditions should be easy to identify, while the controls remain visible. Different geological section scales support different decisions without a separate geosteering minigame.

**Implementation.** The full geological section, target zoom and geosteering view support the transition from planning to keeping the wellbore within the formation. Depth and horizontal displacement scales, trajectory forecasts, instruments and available operations are brought together in one interface. Numeric readouts have fixed positions, and the simulation pauses when operational dialogs are opened.

![Geosteering, trajectory forecast, formation boundaries and key readings](screenshots/geosteering-en.png)

**Validation.** Visual and browser checks covered the menu, console and dialogs at 1366×768 and 1920×1080, including stable numeric readout positions, contextual guidance placement, scales and consistent geometry. Navigation between windows, saving and cancellation of current well replacement were also tested. [UI tests](../tests/uiModel.test.ts) · [guided demo](../tests/guided-demo.test.ts) · [browser checks](../tests/menu-smoke.cjs).

**Further testing.** During the first independent assignment, observe whether players find the relevant indicator before changing drilling settings and where they have difficulty finding information.

## 4. Learning on the actual console without risking a saved well

**Problem.** Requiring players to read a lengthy technical manual before playing creates a high barrier to entry. The original trial session launched an actual simulated well, but presented only basic theoretical explanations without guiding players through the interface itself. During rapid automated drilling, some changes in instrument readings were difficult to notice.

**Alternatives.** Retain text-based help; create a separate scripted tutorial with different controls; or use the actual game systems in an isolated demonstration session.

**Decision and rationale.** The third approach was chosen. Players learn by changing a setting themselves, observing the consequences and understanding how these relate to the objective. More detailed engineering help is available for those who want to explore the subject further.

**Implementation.** The demo presents contextual cards beside the relevant interface sections, dims secondary areas, slows important changes and highlights instrument readings. Players can pause or skip waiting. The tutorial introduces drilling settings, trajectory control, examples of complications and the report. In the final interval, players can change the target inclination while drilling; the normal scoring system takes the actual trajectory into account. The trial does not overwrite the main saved well.

![Quick demo available from the main menu](screenshots/main-menu-en.png)

**Validation.** During a check of the selected transition between rock types, the rate of penetration (ROP) decreased from 21.6 to 18.4 m/h at an unchanged weight on bit; this transition became a clear example of changing instrument readings. Automated browser playthroughs tested both complication examples, inclination changes, the report walkthrough, replaying, exiting and save isolation. [Learning system](HELP_AND_LOCALIZATION.md) · [guided demo](../tests/guided-demo.test.ts) · [save tests](../tests/compiled-session.test.cjs).

**Further testing.** Record where newcomers pause the game, skip an explanation, misinterpret readings or ask for help; give them an independent assignment after the demo.

## 5. Evaluating the quality of assignment completion

**Problem.** Scoring solely by drilled footage or drilling speed would encourage leaving the target formation and ignoring risks. In addition, the evaluation criteria differ between development and exploration wells.

**Alternatives.** A binary success or failure rating; a single speed or cost metric; or a clear breakdown of points based on the assignment requirements.

**Decision and rationale.** A transparent score out of 100 was chosen, accompanied by a report of the events that actually occurred. Players can compare their result against the original assignment and identify one decision to change on the next attempt.

**Implementation.** For a development well:

| Criterion | Maximum score |
| --- | ---: |
| Hitting the geological target | 25 |
| Entry inclination and direction | 15 |
| Footage drilled within the productive formation | 35 |
| Budget and complication management | 25 |
| **Total** | **100** |

For an exploration well, horizontal footage is replaced by coring coverage, core recovery and core integrity; the entry criterion accounts for the approach and well profile. Ending a run early freezes the current state and awards only the points earned so far. The report includes the actual well profile, expenses, drilling mode statistics and advice based on recorded events. The same assignment can be retried.

![Example final well report with scoring criteria](screenshots/report-en.png)

**Validation.** Tests confirm that drilling outside the designated productive formation does not count towards the required footage, an exploration well cannot be completed by accumulating horizontal footage, and costs reconcile without double-counting trips. The automated demo playthrough reaches the final report using predefined test actions. [Assignment tests](../tests/wellProject.test.ts) · [reports](../tests/reporting.test.ts) · [scenarios](../tests/geology.test.ts).

**Further testing.** Ask players to interpret their score and identify one change for a repeat attempt; assess whether the report helps them formulate a specific decision.

## Iterative development and validation status

The project evolved from a playable prototype towards more interconnected mechanics and refined geological scenarios, followed by improvements to the interface and tutorial. Validation included my own playthroughs, targeted regression scenarios and checks of generated conditions. For version 0.4.0-beta.2, type checking, 195 automated tests, the production build and Russian and English browser scenarios all passed. The [web version](https://curioustea.github.io/Drilling-Maestro-Simulator/) is available to play. [Validation results](README.md#validation).

These results demonstrate functional correctness and the consistency of the game model. Clarity for new audiences and the perceived fairness of the game's constraints remain to be assessed in user testing sessions.

[Play Drilling Maestro](https://curioustea.github.io/Drilling-Maestro-Simulator/) · [Screenshots](screenshots/README.md) · [Development history](CHANGELOG.md)
