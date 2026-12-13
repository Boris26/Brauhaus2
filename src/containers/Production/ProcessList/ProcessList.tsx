import {SettingsNumberField} from '../../Settings/components/SettingsNumberField/SettingsNumberField';
import {MashQuantities} from '../../../model/MashQuantities';
import type {TemperatureSensorRole} from '../../../model/TemperatureSensors';
import {ambientReadingText} from '../../../utils/temperatureSensor';
import React from "react";
import './ProcessList.css';
import {Beer} from "../../../model/Beer";
import {BrewingStatus, ProcessMode, ProcessPhase, ProcessState, WaitingFor} from "../../../model/brewingStatus.types";
import {TimeFormatter} from "../../../utils/TimeFormatter";
import {getConfirmationRequestViewModel, getTargetTemperature} from "../../../utils/brewingStatus/selectors";
import {ControlConfirmationNotice, HopReminderNotice} from "../components/InlineProcessNotice/InlineProcessNotice";
import {createProcessSteps, getActiveProcessStepIndex, ProcessListCurrentStep, ProcessListDurationUnit, ProcessListStep} from '../../../utils/brewingStatus/processSteps';

export {createProcessSteps, getActiveProcessStepIndex, ProcessListDurationUnit, ProcessListEntryType} from '../../../utils/brewingStatus/processSteps';
export type {ProcessListCurrentStep, ProcessListStep, ProcessStepDetail} from '../../../utils/brewingStatus/processSteps';

export interface ProcessListProps {
    selectedBeer: Beer;
    currentStepIndex: number; // 1-based PI-control currentStep.index
    currentStep?: ProcessListCurrentStep;
    onNextStep?: () => void;
    isNextStepDisabled?: boolean;
    brewingStatus?: BrewingStatus;
    remainingSeconds?: number;
    displayMode?: 'combined' | 'overview' | 'current';
    confirmationPending?: boolean;
    confirmationError?: string;
    confirmationStatusText?: string;
    onConfirmWaiting?: (quantities?: MashQuantities) => void;
    hopReminderName?: string;
    onCompleteHopReminder?: () => void;
    onStartBrewing?: (ambientTemperatureC?: number) => void;
    isStartBrewingDisabled?: boolean;
    startBrewingWarning?: string;
    forecastPreview?: React.ReactNode;
    ambientSensor?: TemperatureSensorRole;
}

interface ProcessListState {
    testStepIndex: number | null;   // interner Test-Index
}

export class ProcessList extends React.Component<ProcessListProps, ProcessListState> {
    activeStepRef: React.RefObject<HTMLLIElement>;
    simpleBarRef: React.RefObject<HTMLDivElement>;

    constructor(props: ProcessListProps) {
        super(props);

        this.state = {
            testStepIndex: null,
        };

        this.activeStepRef = React.createRef();
        this.simpleBarRef = React.createRef();
    }

    // Welcher UI-Array-Index soll wirklich verwendet werden? (Test oder echter)
    get effectiveStepIndex(): number {
        return this.state.testStepIndex ?? getActiveProcessStepIndex(createProcessSteps(this.props.selectedBeer), this.props.currentStepIndex, this.props.currentStep);
    }

    componentDidUpdate(prevProps: ProcessListProps, prevState: ProcessListState) {
        const prevIndex = prevState.testStepIndex ?? getActiveProcessStepIndex(createProcessSteps(prevProps.selectedBeer), prevProps.currentStepIndex, prevProps.currentStep);
        const newIndex = this.effectiveStepIndex;

        if (
            prevIndex !== newIndex &&
            this.activeStepRef.current &&
            this.simpleBarRef.current
        ) {
            setTimeout(() => {
                const scrollWrapper = this.simpleBarRef.current; // ⭐ direkt das Scroll-Element
                const activeNode = this.activeStepRef.current;

                if (scrollWrapper && activeNode) {
                    // Variante mit getBoundingClientRect: aktiven Step ganz nach oben
                    const containerRect = scrollWrapper.getBoundingClientRect();
                    const nodeRect = activeNode.getBoundingClientRect();

                    scrollWrapper.scrollTop += (nodeRect.top - containerRect.top);

                    // Alternative (falls dir lieber):
                    // scrollWrapper.scrollTop = activeNode.offsetTop - scrollWrapper.offsetTop;
                }
            }, 0);
        }
    }

    // Test-Step erhöhen (wrap-around)
    stepTestForward = () => {
        const steps = createProcessSteps(this.props.selectedBeer);

        this.setState(prev => {
            const baseIndex = prev.testStepIndex ?? getActiveProcessStepIndex(steps, this.props.currentStepIndex, this.props.currentStep);
            const next = baseIndex + 1;
            return { testStepIndex: next >= steps.length ? 0 : next };
        });
    };

    renderStepDetails(step: ProcessListStep): React.ReactNode {
        const details: string[] = [];
        if (typeof step.detail?.temperature === 'number' && Number.isFinite(step.detail.temperature) && step.detail.temperature > 0) {
            details.push(`${step.detail.temperature} °C`);
        }
        if (typeof step.detail?.duration === 'number' && Number.isFinite(step.detail.duration) && step.detail.duration > 0) {
            const durationMinutes = step.detail.durationUnit === ProcessListDurationUnit.SECONDS
                ? step.detail.duration / 60
                : step.detail.duration;
            details.push(`${Math.round(durationMinutes)} min`);
        }
        if (step.detail?.confirmationRequired) {
            details.push('Bestätigung erforderlich');
        }

        return details.length > 0 ? <span className="process-step-meta">{details.join(' · ')}</span> : null;
    }

    getCurrentStepTitle(activeStep: ProcessListStep | undefined): string {
        return activeStep?.name ?? this.props.currentStep?.name ?? 'Kein aktiver Prozessschritt';
    }

    getCurrentStepMeta(isProcessStarted: boolean): React.ReactNode {
        const {brewingStatus} = this.props;
        const targetTemperature = getTargetTemperature(brewingStatus, this.props.selectedBeer);
        const metaItems: React.ReactNode[] = [];

        if (!isProcessStarted) {
            metaItems.push(<span key="ready" className="current-step-time">Bereit zum Start</span>);
            return <div className="current-step-meta">{metaItems}</div>;
        }

        if (typeof targetTemperature === 'number' && Number.isFinite(targetTemperature) && targetTemperature > 0) {
            const isDecoction = brewingStatus?.currentStep?.phase === ProcessPhase.DECOCTION;
            metaItems.push(
                <span key="temperature" className="current-step-temperature">
                    {isDecoction && <small>Hauptmaische · gehaltene Rasttemperatur</small>}
                    {targetTemperature} °C
                </span>
            );
        }

        return <div className="current-step-meta">{metaItems}</div>;
    }

    isHeatingStatus(): boolean {
        return this.props.brewingStatus?.currentStep?.mode === ProcessMode.HEATING;
    }

    isWaitingStatus(): boolean {
        const waitingFor = this.props.brewingStatus?.waiting?.waitingFor;
        return this.props.brewingStatus?.currentStep?.mode === ProcessMode.WAITING || (waitingFor !== undefined && waitingFor !== WaitingFor.NONE);
    }

    isTimedStatus(): boolean {
        const duration = Number(this.props.brewingStatus?.currentStep?.duration);
        return this.props.brewingStatus?.process?.state === ProcessState.ACTIVE
            && this.props.brewingStatus.currentStep?.mode === ProcessMode.TIMER_RUNNING
            && Number.isFinite(duration)
            && duration > 0;
    }

    formatTemperature(value: number): string {
        return value.toLocaleString('de-DE', {maximumFractionDigits: 1});
    }

    renderTemperatureProgress(): React.ReactNode {
        const currentTemperature = Number(this.props.brewingStatus?.temperature?.current);
        const targetTemperature = getTargetTemperature(this.props.brewingStatus, this.props.selectedBeer);
        if (!Number.isFinite(currentTemperature) || currentTemperature <= 0 || typeof targetTemperature !== 'number' || !Number.isFinite(targetTemperature) || targetTemperature <= 0) {
            return null;
        }

        return <span className="current-step-status-detail">{this.formatTemperature(currentTemperature)} °C von {this.formatTemperature(targetTemperature)} °C</span>;
    }

    getRemainingTimeText(): string | undefined {
        const {remainingSeconds} = this.props;
        if (!this.isTimedStatus() || typeof remainingSeconds !== 'number') {
            return undefined;
        }
        return TimeFormatter.formatSecondsToHMS(Math.max(0, remainingSeconds));
    }

    renderStatusSection(isProcessStarted: boolean): React.ReactNode {
        if (!isProcessStarted) {
            return <div className="current-step-status current-step-status--reserved" aria-label="Statusbereich" />;
        }
        if (this.props.brewingStatus?.process?.state === ProcessState.FINISHED) {
            return (
                <div className="current-step-status" aria-label="Statusbereich">
                    <span className="current-step-status-label">Status</span>
                    <span className="current-step-status-value">Brauvorgang abgeschlossen</span>
                </div>
            );
        }
        if (this.isHeatingStatus()) {
            const statusText = this.props.brewingStatus?.heating?.followsDecoction === true
                ? 'Hauptmaische wird nach der Dekoktion aufgeheizt'
                : 'Zieltemperatur wird erreicht';
            return (
                <div className="current-step-status" aria-label="Statusbereich">
                    <span className="current-step-status-label">Status</span>
                    <span className="current-step-status-value">{statusText}</span>
                    {this.renderTemperatureProgress()}
                </div>
            );
        }
        if (this.isWaitingStatus()) {
            return (
                <div className="current-step-status" aria-label="Statusbereich">
                    <span className="current-step-status-label">Status</span>
                    <span className="current-step-status-value">Wartet auf Bestätigung</span>
                </div>
            );
        }
        if (!this.isTimedStatus()) {
            return (
                <div className="current-step-status" aria-label="Statusbereich">
                    <span className="current-step-status-label">Status</span>
                    <span className="current-step-status-value">Schritt wird ausgeführt</span>
                </div>
            );
        }

        const progressPercent = this.getStepProgressPercent();
        const remainingTimeText = this.getRemainingTimeText();
        if (progressPercent === undefined || remainingTimeText === undefined) {
            return (
                <div className="current-step-status" aria-label="Statusbereich">
                    <span className="current-step-status-label">Status</span>
                    <span className="current-step-status-value">Schritt wird ausgeführt</span>
                </div>
            );
        }

        return (
            <div className="current-step-status" aria-label="Statusbereich">
                <div className="current-step-progress" aria-label={`Fortschritt ${progressPercent}%`}>
                    <div className="current-step-progress-header">
                        <span>Fortschritt</span>
                        <span>{progressPercent} %</span>
                    </div>
                    <div className="current-step-progress-track">
                        <div className="current-step-progress-fill" style={{width: `${progressPercent}%`}} />
                    </div>
                </div>
                <div className="current-step-remaining" aria-label="Restzeit">
                    <span className="current-step-remaining-label">Restzeit</span>
                    <span className="current-step-remaining-value">{remainingTimeText}</span>
                </div>
            </div>
        );
    }

    renderInlineNotice(): React.ReactNode {
        const confirmationRequest = getConfirmationRequestViewModel(this.props.brewingStatus);
        if (confirmationRequest) {
            const heldMashTemperature = this.props.brewingStatus?.currentStep?.phase === ProcessPhase.DECOCTION
                ? getTargetTemperature(this.props.brewingStatus, this.props.selectedBeer)
                : undefined;
            if (confirmationRequest.waitingFor === 'MASHING_IN_CONFIRMATION' && this.props.onConfirmWaiting) {
                return <MashInQuantitiesNotice request={confirmationRequest} pending={this.props.confirmationPending === true}
                    onConfirm={this.props.onConfirmWaiting} errorMessage={this.props.confirmationError}
                    statusText={this.props.confirmationStatusText}/>;
            }
            return <ControlConfirmationNotice request={confirmationRequest} pending={this.props.confirmationPending === true} onConfirm={this.props.onConfirmWaiting && (() => this.props.onConfirmWaiting?.())} heldMashTemperature={heldMashTemperature} errorMessage={this.props.confirmationError} statusText={this.props.confirmationStatusText} />;
        }
        if (this.props.hopReminderName && this.props.onCompleteHopReminder) {
            return <HopReminderNotice hopName={this.props.hopReminderName} onDone={this.props.onCompleteHopReminder} />;
        }
        return null;
    }


    getStepProgressPercent(): number | undefined {
        const {brewingStatus, remainingSeconds} = this.props;
        const duration = Number(brewingStatus?.currentStep?.duration);
        if (!Number.isFinite(duration) || duration <= 0) {
            return undefined;
        }

        const elapsedFromRemaining = typeof remainingSeconds === 'number'
            ? duration - remainingSeconds
            : Number(brewingStatus?.currentStep?.elapsedTime);
        if (!Number.isFinite(elapsedFromRemaining)) {
            return undefined;
        }

        return Math.min(100, Math.max(0, Math.round(elapsedFromRemaining * 100 / duration)));
    }

    render() {
        const { selectedBeer, onNextStep, isNextStepDisabled = false, brewingStatus, displayMode = 'combined' } = this.props;
        const steps = createProcessSteps(selectedBeer);
        const hasRecipeProcess = steps.length > 0;
        const isProcessStarted = brewingStatus !== undefined && brewingStatus.process?.state !== ProcessState.IDLE;
        const stepIndex = isProcessStarted && hasRecipeProcess ? this.effectiveStepIndex : -1;
        const activeStep = stepIndex >= 0 ? steps[stepIndex] : undefined;
        const upcomingSteps = stepIndex >= 0 ? steps.slice(stepIndex + 1) : steps;
        const progressLabel = stepIndex >= 0 ? `${stepIndex + 1} / ${steps.length}` : '';
        const confirmationRequest = getConfirmationRequestViewModel(brewingStatus);

        const currentStepCard = hasRecipeProcess ? (
            <>
                <div className="current-process-label">{isProcessStarted ? 'Aktiver Schritt' : 'Brauprozess'}</div>
                <section className={`current-process-step${confirmationRequest ? ' current-process-step--action-required' : ''}`} aria-label="Aktueller Prozessschritt">
                    {!isProcessStarted ? (
                        <div className="process-start-state">
                            <h4>Brauprozess</h4>
                            {this.props.forecastPreview}
                            <BrewStartFields disabled={this.props.isStartBrewingDisabled} ambient={this.props.ambientSensor}
                                onStart={this.props.onStartBrewing}/>
                            {this.props.startBrewingWarning && <p className="sensorStartWarning" role="alert">{this.props.startBrewingWarning}</p>}
                        </div>
                    ) : (
                        <>
                            <div className="current-step-heading">
                                <div><h4>{this.getCurrentStepTitle(activeStep)}</h4></div>
                                {this.getCurrentStepMeta(true)}
                            </div>
                            {!confirmationRequest && this.renderStatusSection(true)}
                            {this.renderInlineNotice()}
                        </>
                    )}
                </section>
            </>
        ) : <div className="process-empty-state">Kein Bier für den Brauvorgang ausgewählt.</div>;

        if (displayMode === 'current') {
            return <div className="current-step-panel">{currentStepCard}</div>;
        }

        return (
            <div className="process-list">
                <div className="process-card-header">
                    <h3 className="process-title">Prozess</h3>
                    {progressLabel && <span className="process-progress-count">{progressLabel}</span>}
                </div>

                <ul className="process-list-legacy" aria-hidden="true">
                    {steps.map((step, idx) => (
                        <li
                            key={`legacy-${step.name}-${idx}`}
                            ref={idx === stepIndex ? this.activeStepRef : undefined}
                            className={"process-step" + (idx === stepIndex ? " active" : "")}
                        >
                            <span className="step-number">{idx + 1}.</span> {step.name}
                        </li>
                    ))}
                </ul>

                {!hasRecipeProcess ? (
                    <div className="process-empty-state">Kein Bier für den Brauvorgang ausgewählt.</div>
                ) : (
                    <>
                        {displayMode === 'combined' && currentStepCard}

                        <section className="upcoming-process" aria-label="Ablauf">
                            <h4>Ablauf</h4>
                            <div className="upcoming-process-scroll">
                                {upcomingSteps.length > 0 ? (
                                    <ul>
                                        {upcomingSteps.map((step, idx) => (
                                            <li key={`${step.name}-${idx}`} className="upcoming-process-step">
                                                <span className="upcoming-step-marker" aria-hidden="true" />
                                                <span className="upcoming-step-content">
                                                    <span className="upcoming-step-name">{step.name}</span>
                                                    {this.renderStepDetails(step)}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="process-complete-state">Keine weiteren Schritte.</p>
                                )}
                            </div>
                        </section>
                    </>
                )}

                {onNextStep && (
                    <>
                        <hr className="next-step-separator" />
                        <div className="next-step-btn-container">
                            <button
                                className="nextStepBtn"
                                onClick={onNextStep}
                                disabled={isNextStepDisabled}
                                aria-disabled={isNextStepDisabled}
                                title={isNextStepDisabled ? "Nächster Prozessschritt ist nicht verfügbar" : "Nächster Prozessschritt"}
                            >
                                Nächster Schritt
                            </button>
                        </div>
                    </>
                )}
            </div>
        );
    }
}

const MashInQuantitiesNotice = ({onConfirm, ...props}: Omit<React.ComponentProps<typeof ControlConfirmationNotice>, 'onConfirm'>
    & {onConfirm: (quantities?: MashQuantities) => void}) => {
    const [water, setWater] = React.useState('');
    const [malt, setMalt] = React.useState('');
    const invalid = [water, malt].some(value => value !== '' && (!Number.isFinite(Number(value)) || Number(value) <= 0));
    const submit = () => {
        if (invalid) return;
        const quantities = {...(water && {waterLiters: Number(water)}), ...(malt && {maltKg: Number(malt)})};
        onConfirm(water || malt ? quantities : undefined);
    };
    return <>
        <details>
            <summary>Tatsächliche Einmaischmengen erfassen (optional)</summary>
            <SettingsNumberField value={water} onChange={setWater} label="Wasser im Kessel" unit="l" min={0} step={0.1} disabled={props.pending}/>
            <SettingsNumberField value={malt} onChange={setMalt} label="Zugegebene Schüttung" unit="kg" min={0} step={0.1} disabled={props.pending}/>
            {invalid && <p role="alert">Tatsächliche Mengen müssen positiv sein.</p>}
        </details>
        <ControlConfirmationNotice {...props} onConfirm={invalid ? undefined : submit}/>
    </>;
};

const BrewStartFields = ({disabled, onStart, ambient}: {
    disabled?: boolean; ambient?: TemperatureSensorRole; onStart?: (ambientTemperatureC?: number) => void;
}) => {
    const [ambientDraft, setAmbient] = React.useState('');
    const temperature = ambientDraft === '' ? undefined : Number(ambientDraft);
    const invalid = temperature !== undefined && (!Number.isFinite(temperature) || temperature < -30 || temperature > 65);
    return <>
        {ambient && ambient.health !== 'DISABLED' && <p>{ambientReadingText(ambient)}</p>}
        <SettingsNumberField label="Umgebungstemperatur (optional)" unit="°C" value={ambientDraft} onChange={setAmbient}
            description="Manueller Ersatzwert, falls keine gültige automatische Messung verfügbar ist." min={-30} max={65} step={0.1} invalid={invalid}/>
        {invalid && <p role="alert">Die Umgebungstemperatur muss zwischen −30 und 65 °C liegen.</p>}
        <button className="startBtn" type="button" disabled={disabled || invalid} onClick={() => onStart?.(temperature)}>Brauvorgang starten</button>
    </>;
};
