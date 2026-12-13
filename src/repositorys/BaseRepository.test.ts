import {api} from './BaseRepository';

it('does not impose a timeout shorter than the sensor gateway request', () => {
  const timeout = api.defaults.timeout ?? 0;
  expect(timeout === 0 || timeout > 15000).toBe(true);
});
