# Drilling Maestro

**[Play in your browser](https://curioustea.github.io/Drilling-Maestro-Simulator/)** · **[Download for Windows x64](https://github.com/curioustea/Drilling-Maestro-Simulator/releases/tag/v0.4.0-beta.2)** · [Русская версия](README.ru.md) · **Version 0.4.0-beta.2** · Playable pre-release · EN / RU

**Drilling Maestro is a 2D simulator of directional oil and gas well construction.** The aim is to let players drill a well under conditions that approximate real-world drilling. Plan a trajectory through the geological section, steer the bit into the target formation, adjust drilling parameters, manage equipment and respond to changing downhole conditions while completing the assignment within budget.

![Drilling Maestro main menu and well schematic](docs/screenshots/main-menu-en.png)

## Play the game

Open the browser version or download the portable Windows ZIP using the links above. You can also [run the game locally or build it from source](#run-from-source). Start with **Quick demo** to learn the drilling controls, or choose **New well** to work through a full assignment.

The guided demo introduces the actual drilling console, changes in rock conditions, directional steering, example complications and the final report. It uses a separate trial session, so exploring it does not overwrite a saved well.

## What you do

**Choose an assignment → plan the trajectory → drill and monitor → respond to changing conditions → evaluate the result → retry.**

| System | Player decisions and consequences |
| --- | --- |
| Well planning and geology | Six fictionalized regional field scenarios, development and exploration wells, J-shaped, turn-back and S-shaped profiles. The player follows a generated assignment and a geological forecast. |
| Directional drilling | Rotary drilling, slide drilling with a downhole motor (PDM), and rotary steerable system (RSS). Steering and equipment choices affect trajectory, load transfer, time and costs. |
| Drilling and well construction | Adjust weight on bit, rotation, flow and mud density; account for rock properties, hydraulics, casing, tool wear and tripping. Exploration includes coring. |
| Complications and resources | Monitor pressure, returns, torque and sticking risk; respond to influx, losses and other complications. Equipment and recovery operations consume time and budget. |
| Outcome and replay | A scored report shows target fulfilment, reservoir footage or core recovery, costs, operating statistics and recommendations. Retry the same assignment to compare decisions. |

![Guided drilling console with target formation, predicted trajectory, reservoir footage and active steering controls](docs/screenshots/geosteering-en.png)

*Actual gameplay: keeping the well within the target formation during the guided demo.*

## Game design approach

- **Meaningful trade-offs:** faster drilling is not always the best strategy. Mechanical limits, wear, pressure conditions, productive footage and cost interact.
- **Uncertainty with feedback:** the geological forecast is available before drilling, while fixed scenario-specific actual conditions are revealed through the simulation. Instrument readings, warnings and the projected trajectory help players make decisions instead of guessing.
- **Progressive learning:** a guided experience uses the real controls, highlights the relevant parameter and slows down key changes. Interactive help separates basic concepts from deeper engineering explanations.
- **Outcome-driven assessment:** the scoring system rewards the assigned objective and budget/risk management, not simply metres drilled. Reports and repeatable assignments close the learning loop.

[More screenshots: assignment, full section, complication feedback, help and final report](docs/screenshots/README.md).

## About the project

Drilling Maestro is a personal project made by a drilling and well construction engineer. It brings the technical principles of well construction into an interactive simulation, informed by published geological and engineering sources. Personal contribution – design the simulation rules, define engineering assumptions and scenario requirements, and review the behaviour through gameplay and regression checks. Generative AI assists with implementing the code, tests, interface and part of documentation.

## Technology and validation

- React, TypeScript, Vite, Canvas 2D, Tailwind CSS; Electron for the Windows build and a service worker for the PWA.
- Simulation logic, scenarios, UI, localization and session storage are separated in the codebase. No external API or API key is required to play.
- **Validation on 15 December 2026 (0.4.0-beta.2):** TypeScript check, 195/195 automated tests and production build passed. Browser checks passed for the RU menu and save lifecycle, plus EN settings, help, project selection, gameplay, guided demo and report at desktop sizes (1366×768 and 1920×1080). See [testing](docs/README.md#validation).
- The geological scenarios and engineering models use approximations calibrated for simulation gameplay. The application is intended for interactive simulation, not for calculating or operating a real well.

## Run from source

Requires **Node.js 22.18+** and npm. Use the included lockfile.

```bash
npm ci
npm run dev
```

Open the local URL printed by Vite. For a production-like web build:

```bash
npm run build
npm run preview
```

For Windows, run `build-windows-exe.bat` on Windows or `npm run dist:win`. The result is `release/Maestro Drilling.exe`; keep the entire `release/` directory together. See the [Windows build guide](docs/WINDOWS_DESKTOP_GUIDE.md).

The portable Windows package is for Windows x64 and is not code-signed. Extract the entire ZIP before starting the executable; the installed Node.js runtime is not needed to play.

## Further reading

- [Gameplay guide and project documentation](docs/README.md) – game mechanics, controls, model assumptions and validation.
- [Game Design Case Study](docs/DESIGN_CASE_STUDY.md) – five design decisions, their trade-offs and validation.
- [Screenshots](docs/screenshots/README.md) – actual captures of this pre-release.
- [Changelog](docs/CHANGELOG.md) – development history (Russian).
