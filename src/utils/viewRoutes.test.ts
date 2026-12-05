import {UiMode} from '../enums/eUiMode';
import {Views} from '../enums/eViews';
import {getFinishedBeerIdFromPath, getMeasurementDataPath, getViewForPath} from './viewRoutes';

describe('measurement data route', () => {
  it('builds and resolves the route including encoded finished-beer ids', () => {
    const path = getMeasurementDataPath('brew/id 1');
    expect(path).toBe('/finished-brews/brew%2Fid%201/measurements');
    expect(getFinishedBeerIdFromPath(path)).toBe('brew/id 1');
    expect(getViewForPath(path, UiMode.DESKTOP)).toBe(Views.MEASUREMENT_DATA);
  });
});

describe('settings routes', () => {
  it.each(['/settings', '/settings/controller/calibration', '/settings/fermentation/notifications', '/settings/unknown'])(
    'keeps %s in the settings shell in both UI modes', path => {
      expect(getViewForPath(path, UiMode.DESKTOP)).toBe(Views.SETTINGS);
      expect(getViewForPath(path, UiMode.CONTROLLER)).toBe(Views.SETTINGS);
    }
  );

  it('does not capture unrelated paths with a shared prefix', () => {
    expect(getViewForPath('/settings-preview', UiMode.DESKTOP)).toBe(Views.MAIN);
  });
});
