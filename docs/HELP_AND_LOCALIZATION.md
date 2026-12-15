# Help and localization

[Documentation index](README.md) · Version 0.4.0-beta.1

## Learning design

- The default help tab, **Game basics**, explains objectives, the console and the core play loop.
- Interactive diagrams let a player explore the relationship between inclination and trajectory, and between drilling fluid density and typical complication states without altering the active well.
- Engineering tabs cover steering, geosteering, hydraulics/penetration and complications. A separate well-control trainer is available from help.
- The guided demo uses the same console as the main game, highlights the current control, explains upcoming changes and allows the player to pause or skip automated waiting. Incident previews and the report are introduced in context.
- Demo and help activities are separate from the main save. Users can return to the main menu or switch to free practice from the tour.

## Localization

The game supports Russian and English. Choose the language in settings or in the main menu. Preferences are persisted separately from the well session.

- `src/i18n/catalog.ts` contains the central English translation catalog; `src/i18n/index.ts` exposes localization utilities.
- `src/config/preferences.ts` handles preferences independently of the well save.
- [Terminology reference](TERMINOLOGY.md) records the approved professional vocabulary and English equivalents.
- `tests/localization.test.ts` checks translation keys/placeholders and preferences. `npm run test:localization` exercises actual English UI, settings, assignment, help, demo and report in a browser. See [validation](README.md#validation).

The onboarding flow has been tested through automated gameplay scenarios.
