import { Views } from '../enums/eViews';
import { UiMode } from '../enums/eUiMode';
import { canonicalSettingsPath, isSettingsPath } from './settingsRoutes';
import { confirmLeavingSettings } from './settingsLeaveGuard';
import { getUiMode } from './uiMode';
import { CONTROLLER_HOME_VIEW, isViewAllowed, resolveAllowedView } from './viewConfig';

const viewToPath: Record<Views, string> = {
  [Views.DASHBOARD]: '/dashboard',
  [Views.MAIN]: '/',
  [Views.PRODUCTION]: '/production',
  [Views.DATABASE]: '/database',
  [Views.FINISHED_BREWS]: '/finished-brews',
  [Views.BREWING_CALCULATIONS]: '/brewing-calculations',
  [Views.INGREDIENTS]: '/ingredients',
  [Views.SETTINGS]: '/settings',
  [Views.VERSION]: '/version',
  [Views.MEASUREMENT_DATA]: '/finished-brews/measurements',
};

const measurementPathPattern = /^\/finished-brews\/([^/]+)\/measurements$/;

export const getMeasurementDataPath = (finishedBeerId: string): string =>
  `/finished-brews/${encodeURIComponent(finishedBeerId)}/measurements`;

export const getFinishedBeerIdFromPath = (path: string): string | undefined => {
  const match = path.replace(/\/$/, '').match(measurementPathPattern);
  if (!match) return undefined;
  try { return decodeURIComponent(match[1]); } catch (_) { return undefined; }
};

export const getPathForView = (view: Views): string => viewToPath[view];

export const getViewForPath = (path: string, mode: UiMode = getUiMode()): Views => {
  const normalized = path.toLowerCase().replace(/\/$/, '') || '/';
  if (isSettingsPath(normalized)) return Views.SETTINGS;
  if (measurementPathPattern.test(normalized)) return mode === UiMode.DESKTOP ? Views.MEASUREMENT_DATA : CONTROLLER_HOME_VIEW;
  if (mode === UiMode.CONTROLLER && normalized === '/beers') return Views.MAIN;
  const match = (Object.entries(viewToPath) as Array<[string, string]>).find(([, route]) => route === normalized);
  const matchedView = match ? Number(match[0]) as Views : undefined;
  if (mode === UiMode.CONTROLLER) {
    if (normalized === '/') return CONTROLLER_HOME_VIEW;
    return matchedView !== undefined && isViewAllowed(matchedView, mode)
      ? matchedView
      : CONTROLLER_HOME_VIEW;
  }
  return matchedView ?? Views.MAIN;
};

export const resolveInitialView = (): Views => {
  const mode = getUiMode();
  if (typeof window === 'undefined') return mode === UiMode.CONTROLLER ? CONTROLLER_HOME_VIEW : Views.MAIN;
  const view = getViewForPath(window.location.pathname, mode);
  if (view === Views.SETTINGS) {
    const path = canonicalSettingsPath(window.location.pathname);
    if (path !== window.location.pathname) window.history.replaceState(window.history.state, '', path);
    return view;
  }
  const resolvedPath = mode === UiMode.CONTROLLER && view === Views.MAIN ? '/beers' : getPathForView(view);
  if (mode === UiMode.CONTROLLER && window.location.pathname !== resolvedPath) {
    window.history?.replaceState?.(null, '', resolvedPath);
  }
  return view;
};

const historyKey = 'brauhausViewPosition';
let acceptedPosition = 0;
let acceptedUrl = '';
let restoring = false;

export function pushAppPath(path: string): void {
  if (window.location.pathname === path) return;
  window.history.pushState({[historyKey]: ++acceptedPosition}, '', path);
  acceptedUrl = window.location.href;
}

export function startViewHistory(onView: (view: Views) => void): void {
  acceptedPosition = window.history.state?.[historyKey] ?? 0;
  acceptedUrl = window.location.href;
  window.history.replaceState({...window.history.state, [historyKey]: acceptedPosition}, '');

  window.addEventListener('popstate', event => {
    const nextPosition = event.state?.[historyKey] as number | undefined;
    if (restoring) {
      restoring = false;
      return;
    }
    const previousPath = new URL(acceptedUrl).pathname;
    const path = window.location.pathname;
    if (isSettingsPath(previousPath) && !isSettingsPath(path) && !confirmLeavingSettings()) {
      if (nextPosition !== undefined && acceptedPosition !== nextPosition) {
        restoring = true;
        window.history.go(acceptedPosition - nextPosition);
      } else {
        window.history.pushState({[historyKey]: acceptedPosition}, '', acceptedUrl);
      }
      return;
    }
    acceptedPosition = nextPosition ?? acceptedPosition;
    if (isSettingsPath(path) && canonicalSettingsPath(path) !== path) {
      window.history.replaceState(event.state, '', canonicalSettingsPath(path));
    }
    acceptedUrl = window.location.href;
    onView(getViewForPath(path));
  });
}

export const pushViewPath = (view: Views): Views => {
  const mode = getUiMode();
  const allowedView = resolveAllowedView(view, mode);
  if (typeof window === 'undefined' || !window.history?.pushState) return allowedView;
  if (isSettingsPath(window.location.pathname)) {
    if (allowedView === Views.SETTINGS || !confirmLeavingSettings()) return Views.SETTINGS;
  }
  pushAppPath(mode === UiMode.CONTROLLER && allowedView === Views.MAIN ? '/beers' : getPathForView(allowedView));
  return allowedView;
};
