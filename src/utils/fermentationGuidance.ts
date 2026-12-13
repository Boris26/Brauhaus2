import {eBrewState} from '../enums/eBrewState';
import {FermentationPhaseHistory, FermentationPhaseState, FermentationPlanEntry, FermentationRecipe, FermentationRecipePhase} from '../model/Fermentation';

export const FERMENTATION_PHASE_ORDER: FermentationPhaseState[] = ['FERMENTATION', 'DIACETYL_REST', 'COLD_CRASH', 'MATURATION'];

export const fermentationPhaseLabel = (state: FermentationPhaseState): string => ({
  FERMENTATION: 'Hauptgärung',
  DIACETYL_REST: 'Diacetylrast',
  COLD_CRASH: 'Cold Crash',
  MATURATION: 'Reifung',
})[state];

export type FermentationPhaseCardStatus = 'completed' | 'active' | 'planned' | 'skipped';

export interface FermentationPhaseCardModel {
  state: FermentationPhaseState;
  label: string;
  status: FermentationPhaseCardStatus;
  recipe?: FermentationRecipePhase;
  plan?: FermentationPlanEntry;
  runs: FermentationPhaseHistory[];
  targetTemperature?: number | null;
  plannedDurationDays?: number | null;
  actualDurationSeconds?: number;
  actualDurationComplete: boolean;
}

const lastTarget = (run: FermentationPhaseHistory): number | null =>
  run.temperatureChanges.length > 0 ? run.temperatureChanges[run.temperatureChanges.length - 1].targetTemperature : run.targetTemperature;

export const deriveFermentationPhaseCards = (
  brewState: eBrewState,
  recipe: FermentationRecipe | undefined,
  plan: FermentationPlanEntry[] | undefined,
  history: FermentationPhaseHistory[] | undefined,
  now = Date.now(),
): FermentationPhaseCardModel[] => {
  const recipeByState = new Map((recipe?.phases ?? []).map(phase => [phase.state, phase]));
  const planByState = new Map((plan ?? []).map(phase => [phase.state, phase]));
  const historyByState = new Map<FermentationPhaseState, FermentationPhaseHistory[]>();
  (history ?? []).forEach(run => historyByState.set(run.state, [...(historyByState.get(run.state) ?? []), run]));

  return FERMENTATION_PHASE_ORDER.flatMap(state => {
    const recipePhase = recipeByState.get(state);
    const planPhase = planByState.get(state);
    const runs = historyByState.get(state) ?? [];
    const isActive = brewState === state;
    if (!recipePhase && !planPhase && runs.length === 0 && !isActive) return [];

    const latestRun = runs[runs.length - 1];
    const knownRecipeBasis = recipe !== undefined && recipe.phases !== null;
    const skipped = brewState === eBrewState.FINISHED && knownRecipeBasis && runs.length === 0 && Boolean(recipePhase || planPhase);
    const status: FermentationPhaseCardStatus = isActive ? 'active' : skipped ? 'skipped' : runs.some(run => run.endedAt !== null) ? 'completed' : 'planned';
    let actualDurationSeconds = 0;
    let hasActualDuration = false;
    let actualDurationComplete = true;
    runs.forEach(run => {
      if (typeof run.actualDurationSeconds === 'number' && Number.isFinite(run.actualDurationSeconds)) {
        actualDurationSeconds += run.actualDurationSeconds;
        hasActualDuration = true;
      } else if (run.endedAt === null && Number.isFinite(Date.parse(run.startedAt))) {
        actualDurationSeconds += Math.max(0, (now - Date.parse(run.startedAt)) / 1000);
        hasActualDuration = true;
        actualDurationComplete = false;
      } else {
        actualDurationComplete = false;
      }
    });
    return [{
      state,
      label: fermentationPhaseLabel(state),
      status,
      recipe: recipePhase,
      plan: planPhase,
      runs,
      targetTemperature: latestRun ? lastTarget(latestRun) : planPhase?.targetTemperature ?? recipePhase?.targetTemperature,
      plannedDurationDays: planPhase?.plannedDurationDays ?? recipePhase?.plannedDurationDays,
      actualDurationSeconds: hasActualDuration ? actualDurationSeconds : undefined,
      actualDurationComplete,
    }];
  });
};

export const durationDaysLabel = (days?: number | null): string => {
  if (typeof days !== 'number' || !Number.isFinite(days)) return 'Unbekannt';
  return `${days.toLocaleString('de-DE', {maximumFractionDigits: 1})} ${Math.abs(days) === 1 ? 'Tag' : 'Tage'}`;
};

export const durationSecondsLabel = (seconds?: number | null): string => {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return 'Unbekannt';
  const absoluteSeconds = Math.abs(seconds);
  const unit = absoluteSeconds >= 86_400
    ? {seconds: 86_400, singular: 'Tag', plural: 'Tage'}
    : absoluteSeconds >= 3_600
      ? {seconds: 3_600, singular: 'Stunde', plural: 'Stunden'}
      : absoluteSeconds >= 60
        ? {seconds: 60, singular: 'Minute', plural: 'Minuten'}
        : {seconds: 1, singular: 'Sekunde', plural: 'Sekunden'};
  const value = seconds / unit.seconds;
  const label = value.toLocaleString('de-DE', {maximumFractionDigits: 1});
  return `${label} ${label === '1' || label === '-1' ? unit.singular : unit.plural}`;
};

/** Preserve the browser's UTC offset for the selected local wall-clock value. */
export const localDateAndTimeToOffsetIso = (date: string, time: string): string | undefined => {
  if (!date || !time) return undefined;
  const local = new Date(`${date}T${time}:00`);
  if (!Number.isFinite(local.getTime())) return undefined;
  const offsetMinutes = -local.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absolute = Math.abs(offsetMinutes);
  const offset = `${sign}${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}`;
  return `${date}T${time}:00${offset}`;
};
