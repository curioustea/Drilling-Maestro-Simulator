/** Shared presentation settings. They do not participate in drilling physics. */
export const UI_SETTINGS = {
  headerHeight: 54,
  sidebarWidth: 'clamp(390px, 34vw, 570px)',
  timeBarHeight: 42,
  controlsHeight: 154,
  fontSize: 13,
  labelFontSize: 12,
  valueFontSize: 17,
  gap: 10,
  // Reference instrument marking only: the engine has no pump-pressure cutout.
  sppReferenceMpa: 35,
} as const;

export const MODERN_UI_VARIABLES = {
  '--drill-header-height': `${UI_SETTINGS.headerHeight}px`,
  '--drill-sidebar-width': UI_SETTINGS.sidebarWidth,
  '--drill-time-height': `${UI_SETTINGS.timeBarHeight}px`,
  '--drill-controls-height': `${UI_SETTINGS.controlsHeight}px`,
  '--drill-font-size': `${UI_SETTINGS.fontSize}px`,
  '--drill-label-size': `${UI_SETTINGS.labelFontSize}px`,
  '--drill-value-size': `${UI_SETTINGS.valueFontSize}px`,
  '--drill-gap': `${UI_SETTINGS.gap}px`,
};
