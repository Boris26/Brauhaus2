export const settingsPaths = {
    appearance: '/settings/appearance',
    notifications: '/settings/notifications',
    status: '/settings/controller/status',
    temperatureControl: '/settings/controller/temperature-control',
    sensors: '/settings/controller/temperature-sensors',
    calibration: '/settings/controller/calibration',
    waterFilling: '/settings/controller/water',
    agitator: '/settings/controller/agitator',
    safety: '/settings/controller/safety',
    audio: '/settings/controller/audio',
    fermentation: '/settings/fermentation/notifications',
    services: '/settings/services',
    development: '/settings/development',
} as const;

export type SettingsArea = keyof typeof settingsPaths;

const normalize = (path: string) => path.toLowerCase().replace(/\/+$/, '');

export const isSettingsPath = (path: string) => /^\/settings(?:\/|$)/.test(normalize(path));

export const getSettingsArea = (path: string): SettingsArea =>
    (Object.keys(settingsPaths) as SettingsArea[]).find(area => settingsPaths[area] === normalize(path)) ?? 'appearance';

export const canonicalSettingsPath = (path: string) =>
    normalize(path) === '/settings' ? '/settings' : settingsPaths[getSettingsArea(path)];
