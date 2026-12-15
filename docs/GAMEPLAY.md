# Gameplay guide

[Documentation](README.md) · [Project overview](../README.md) · Version 0.4.0-beta.2

## First session

1. Start the game and choose your preferred language in the menu or settings.
2. Choose **Quick demo** for an introduction to the real console. Follow the highlighted actions; use the provided pause/skip options or switch to free practice. Neither guided demo nor free practice replaces your saved well.
3. For a full game, choose **New well**, select one of the six fields and the well purpose/profile, generate and read the assignment, then accept it. Drilling starts paused.
4. Use the time controls to advance the simulation. Pause when planning a decision or reading detailed information.
5. Inspect **Report** for performance and costs; complete the assignment or finish it early. Retry the same assignment from its report to compare decisions.

## Objectives

Development wells require reaching the geological target, landing according to the assignment and drilling the designated productive interval. J-shaped trajectories and turn-back profiles change the approach to the target.

Exploration wells use an S-shaped profile with a final vertical approach and a coring programme. Core recovery, sample condition and coverage of the designated interval matter, rather than horizontal footage. Coring requires the appropriate assembly and incurs time and cost when retrieving samples.

The selected field changes the target depth and geometry, rock properties, pressure conditions and challenges. The assignment shows the forecast and its uncertainty. Actual conditions are generated once per well and do not change to reward or punish a player's choices.

## Console and decisions

| Area | What the player sees or does |
| --- | --- |
| Section / To target / Geosteering | Compare whole-well context, approach to the target and detailed position within the productive interval. Depth and horizontal departure scales, the drilled path and a projected path support steering decisions. |
| Upper bar | MD (measured depth), TVD (true vertical depth), inclination, budget, assignment, report, help and equipment. |
| Parameters | Set weight on bit (WOB), rotation speed (RPM), flow and mud density. Read actual downhole load, penetration rate, pressure, torque, vibration and returns. |
| Steering | Rotary, slide (PDM) and RSS modes depend on the installed assembly. Buying equipment does not install it; assembly replacement requires a trip. |
| Operations and risk | Review status and warnings, casing and circulation options where available, tripping, equipment and complication-response actions. |
| Time controls | Pause or accelerate simulated time. Time spent on drilling, trips and recovery affects the virtual cost; acceleration itself does not reduce it. |

The dominant relationships are deliberately simplified. Increased WOB, for example, may improve penetration but can increase load, vibration or wear; friction can limit downhole load transfer. Drilling fluid density and circulation interact with the pressure conditions of the exposed formations. The purpose is a legible system of trade-offs, not a procedure for operating an actual well.

## Evaluation and replay

The report gives a score out of 100 with breakdowns for assignment objectives, budget and complications. It shows the actual well profile, recorded statistics and expenses; completed wells can receive recommendations based on observed events. Exploratory and development assignments are evaluated differently. An early finish records only achieved objectives and freezes the run.

## Saving

There is one active well plus a backup. Autosave and manual save are provided; continuing restores the game paused. The demo is isolated from this slot. The browser saves locally in the current site's browser profile; clearing site data removes progress. Windows stores the well in its app data folder, independently of the web version.

Use the in-game **Help** for interaction examples and explanations of the drilling controls.
