export const systemServices = {
    fermentationSensor: 'FermentationSensor',
    victoriaLogs: 'VictoriaLogs',
    postgresql: 'PostgreSQL Administration',
};
export type ServiceKey = keyof typeof systemServices;
export type ServiceSettings = Record<ServiceKey, {webUiUrl: string | null}>;

export function validServiceUrl(value: unknown): value is string {
    if (typeof value !== 'string' || !/^https?:\/\//i.test(value) || /[\s\\]/.test(value)
        || Array.from(value).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) return false;
    try {
        const url = new URL(value);
        const authority = value.split('/')[2];
        return Boolean(url.hostname && !url.username && !url.password && !/[\s%@<>"{}|^`]/.test(authority) && !authority.endsWith(':'));
    } catch { return false; }
}
