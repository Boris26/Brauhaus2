import { connect } from 'react-redux';
import {Views} from '../../../enums/eViews';
import { ApplicationActions, ProductionActions } from '../../../actions/actions';
import {MobileProductionView} from './MobileProductionView';
import {ConfirmStates} from '../../../enums/eConfirmStates';
import type {RootState} from '../../../reducers/rootReducer';

const mapStateToProps = (state: RootState) => ({
    temperature: state.productionReducer.temperature,
    brewingStatus: state.productionReducer.brewingStatus,
    timeAnchor: state.productionReducer.timeAnchor,
    isConfirmPending: state.productionReducer.isConfirmPending,
    confirmError: state.productionReducer.confirmError,
    confirmStatusText: state.productionReducer.confirmation.syncWaiting
        ? 'Controllerstatus wird synchronisiert. Bitte nicht erneut bestätigen.'
        : state.productionReducer.confirmation.phase === 'AwaitingStateTransition'
            ? 'Bestätigung angenommen. Warte auf den aktualisierten Controllerstatus …' : undefined,
    isBrewingStatusStale: state.productionReducer.isBrewingStatusStale,
    realtimeState: state.productionReducer.realtimeState,
    socketConnected: state.productionReducer.socketConnection.connected,
    settingsRoute: state.applicationReducer.view === Views.SETTINGS,
    warnings: state.warningReducer.warnings,
    warningsReceived: state.warningReducer.warningsReceived,
});

const mapDispatchToProps = (dispatch: any) => ({
    navigateSettings: (open: boolean) => {
        const view = open ? Views.SETTINGS : Views.PRODUCTION;
        return dispatch(ApplicationActions.setViewState(view)).payload.view === view;
    },
    confirm: (confirmState: ConfirmStates) => dispatch(ProductionActions.confirm(confirmState))
});

export default connect(mapStateToProps, mapDispatchToProps)(MobileProductionView);
