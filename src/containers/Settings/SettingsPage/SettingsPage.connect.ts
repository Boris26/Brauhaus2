import { connect } from 'react-redux';
import { ApplicationActions } from '../../../actions/actions';
import {SettingsPage} from './SettingsPage';

const mapStateToProps = (state: any) => ({
    debug: state.applicationReducer.debug as boolean,
    agitatorDefaultsSnapshot: state.productionReducer.agitatorDefaults,
    temperatureSensor: state.productionReducer.realtimeState.temperatureSensor,
    socketConnected: state.productionReducer.socketConnection.connected,
    socketId: state.productionReducer.socketConnection.socketId,
    calibration: state.productionReducer.realtimeState.calibration,
    temperatureSensors: state.productionReducer.realtimeState.temperatureSensors,
    temperatureSensorsFresh: state.productionReducer.realtimeState.temperatureSensorsFresh,
});

const mapDispatchToProps = (dispatch: any) => ({
    setDebug: (debug: boolean) => dispatch(ApplicationActions.setDebug(debug)),
});

export default connect(mapStateToProps, mapDispatchToProps)(SettingsPage);
