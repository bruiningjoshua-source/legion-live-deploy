export const PANEL_SEAT_PRESETS = Object.freeze([4, 6, 9, 12]);
export const DEFAULT_PANEL_SEATS = PANEL_SEAT_PRESETS[0];

export const isPanelSeatCount = count => PANEL_SEAT_PRESETS.includes(count);
export const isMultiPanelStream = type => type === 'multi_panel' || type === 'multi_guest';
