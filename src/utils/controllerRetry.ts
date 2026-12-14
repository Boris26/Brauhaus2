const recoveryDelays = [20_000, 40_000, 80_000, 120_000];

export const controllerRetryDelay = (attempt: number): number =>
  recoveryDelays[Math.min(attempt, recoveryDelays.length - 1)];
