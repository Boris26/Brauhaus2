import React, {useEffect, useRef, useState} from 'react';
import {connect} from 'react-redux';
import {Button, CircularProgress} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import EditIcon from '@mui/icons-material/Edit';
import FiberManualRecordIcon from '@mui/icons-material/FiberManualRecord';
import RefreshIcon from '@mui/icons-material/Refresh';
import AppDialog, {DialogCancelButton} from '../../../../components/AppDialog/AppDialog';
import ModalDialog, {DialogType} from '../../../../components/ModalDialog/ModalDialog';
import {FermentationActions} from '../../../../actions/fermentation.actions';
import {eBrewState, isActiveFermentation} from '../../../../enums/eBrewState';
import {FermentationDevice, FermentationGatewaySensorStatus} from '../../../../model/Fermentation';
import {RootState} from '../../../../reducers/rootReducer';
import {assignedDeviceForBeer, freeFermentationDevices} from '../../../../utils/fermentation';

interface OwnProps {
  brewId: string;
  brewState: eBrewState;
  savingLifecycle: boolean;
}

interface Props extends OwnProps {
  assignedDevice?: FermentationDevice;
  devices: FermentationDevice[];
  assignedGatewayStatus?: FermentationGatewaySensorStatus;
  freeDeviceStatuses?: Record<string, FermentationGatewaySensorStatus>;
  gatewayConnected: boolean;
  gatewaySnapshotReady: boolean;
  assigning: string[];
  unassigning: string[];
  updatingDeviceDisplayNames: string[];
  deviceDisplayNameErrors: Record<string, string>;
  temperatureRequests: Record<string, string>;
  temperatureRequestError?: string;
  assignmentError?: string;
  unassignmentError?: string;
  assign: (deviceUid: string, brewId: string) => void;
  unassign: (deviceUid: string, brewId: string) => void;
  updateDeviceDisplayName: (deviceUid: string, brewId: string, displayName: string | null) => void;
  requestTemperature: (brewId: string, deviceUid: string) => void;
}

const connection = (status?: FermentationGatewaySensorStatus) => {
  switch (status?.status) {
    case 'REGISTERED':
    case 'ASSIGNED':
    case 'UNASSIGNED':
      return {label: 'Verbunden', tone: 'connected'};
    case 'DISCONNECTED':
      return {label: 'Nicht erreichbar', tone: 'disconnected'};
    default:
      return {label: 'Unbekannt', tone: 'unknown'};
  }
};

const runtimeLabels = {RUNNING: 'Aktiv', PAUSED: 'Pausiert', IDLE: 'Bereit'};
const dateFormat = new Intl.DateTimeFormat('de-DE', {dateStyle: 'short', timeStyle: 'short'});
const emptyDevices: FermentationDevice[] = [];

export const FermentationSensorControlView: React.FC<Props> = props => {
  const {assignedDevice, brewId, brewState, gatewayConnected, gatewaySnapshotReady} = props;
  const [open, setOpen] = useState(false);
  const [unassignConfirmationOpen, setUnassignConfirmationOpen] = useState(false);
  const [selectedDeviceUid, setSelectedDeviceUid] = useState('');
  const [editingDeviceName, setEditingDeviceName] = useState(false);
  const [deviceNameDraft, setDeviceNameDraft] = useState('');
  const [deviceNameError, setDeviceNameError] = useState('');
  const deviceNameInput = useRef<HTMLInputElement>(null);
  const assignmentWasPending = useRef(false);
  const displayNameWasPending = useRef(false);

  const freeDevices = freeFermentationDevices(props.devices);
  const currentSnapshot = gatewayConnected && gatewaySnapshotReady;
  // A status in Redux can outlive its WebSocket connection. Wait for the new snapshot after reconnect.
  const currentStatus = currentSnapshot ? props.assignedGatewayStatus : undefined;
  // Missing beerId remains compatible with older gateway snapshots. An explicit
  // different beer must never lend its runtime or on-demand controls to this brew.
  const assignmentConfirmed = !currentStatus?.beerId || currentStatus.beerId === brewId;
  const sensorConnection = connection(currentStatus);
  const runtime = assignmentConfirmed && sensorConnection.tone === 'connected' ? currentStatus?.measurementState : undefined;
  const connectionLabel = !gatewayConnected ? 'Gateway nicht erreichbar' : !assignmentConfirmed ? 'Zuordnung wird bestätigt' : sensorConnection.label;
  const sensorTone = !gatewayConnected ? 'disconnected' : !assignmentConfirmed ? 'unknown' : runtime === 'PAUSED' ? 'paused' : sensorConnection.tone;
  const name = assignedDevice?.displayName ?? assignedDevice?.deviceName ?? currentStatus?.deviceName ?? 'Gärsensor';
  const canManageAssignment = brewState === eBrewState.WAITING_FOR_FERMENTATION || isActiveFermentation(brewState);
  const supportsTemperatureRequest = (currentStatus?.capabilities ?? assignedDevice?.capabilities)?.includes('temperature_request');
  const isRequestingTemperature = Boolean(props.temperatureRequests?.[brewId]
    || (assignedDevice && Object.values(props.temperatureRequests ?? {}).includes(assignedDevice.deviceUid)));
  const canRequestTemperature = assignmentConfirmed && canManageAssignment && (currentStatus?.status === 'ASSIGNED' || currentStatus?.status === 'REGISTERED')
    && !isRequestingTemperature && !props.savingLifecycle;

  const isAssigning = props.assigning.includes(selectedDeviceUid);
  const isUnassigning = Boolean(assignedDevice && props.unassigning.includes(assignedDevice.deviceUid));
  const isUpdatingDisplayName = Boolean(assignedDevice && props.updatingDeviceDisplayNames?.includes(assignedDevice.deviceUid));
  const displayNameRequestError = assignedDevice && props.deviceDisplayNameErrors?.[assignedDevice.deviceUid];
  const assignedAt = assignedDevice?.activeAssignment?.assignedAt;
  const cancelDeviceNameEdit = () => { setEditingDeviceName(false); setDeviceNameError(''); };

  useEffect(() => {
    if (assignedDevice) setSelectedDeviceUid('');
  }, [assignedDevice]);
  useEffect(() => {
    if (isAssigning) assignmentWasPending.current = true;
    else if (assignmentWasPending.current) {
      assignmentWasPending.current = false;
      if (!props.assignmentError) setSelectedDeviceUid('');
    }
  }, [isAssigning, props.assignmentError]);
  useEffect(() => {
    if (editingDeviceName) {
      deviceNameInput.current?.focus();
      deviceNameInput.current?.select();
    }
  }, [editingDeviceName]);
  useEffect(() => {
    if (isUpdatingDisplayName) displayNameWasPending.current = true;
    else if (displayNameWasPending.current) {
      displayNameWasPending.current = false;
      if (!displayNameRequestError) cancelDeviceNameEdit();
    }
  }, [isUpdatingDisplayName, displayNameRequestError]);

  const saveDeviceName = () => {
    if (!assignedDevice || isUpdatingDisplayName) return;
    const alias = deviceNameDraft.trim();
    if (!alias) { setDeviceNameError('Bitte einen Sensornamen eingeben.'); return; }
    if (alias.length > 255) { setDeviceNameError('Der Sensorname darf maximal 255 Zeichen lang sein.'); return; }
    if (alias === name.trim()) { cancelDeviceNameEdit(); return; }
    setDeviceNameError('');
    props.updateDeviceDisplayName(assignedDevice.deviceUid, brewId, alias);
  };

  const close = () => {
    setOpen(false);
    cancelDeviceNameEdit();
  };

  return <>
    <button type="button" className={`fermentation-lifecycle-button fermentation-sensor-button is-${assignedDevice ? sensorTone : 'unknown'}`}
      aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <FiberManualRecordIcon aria-hidden="true" />
      {assignedDevice ? <><span className="fermentation-sensor-name" title={name}>{name}</span>
        <small>{connectionLabel}{runtime === 'PAUSED' ? ' · Messung pausiert' : ''}</small></>
        : <span>{canManageAssignment ? 'Gärsensor zuordnen' : 'Gärsensor · Nicht zugeordnet'}</span>}
    </button>
    <AppDialog open={open && !unassignConfirmationOpen} title="Gärsensor" maxWidth="xs" className="fermentation-compact-dialog" onClose={close}
      actions={<DialogCancelButton onClick={close} label="Schließen" />}>
      {assignedDevice ? <>
        <div className="fermentation-device-name">
          {editingDeviceName ? <div className="fermentation-device-name-edit">
            <input ref={deviceNameInput} className="brauhaus-form-control" aria-label="Sensor-Alias" maxLength={255}
              disabled={isUpdatingDisplayName} value={deviceNameDraft}
              onChange={event => { setDeviceNameDraft(event.target.value); setDeviceNameError(''); }}
              onKeyDown={event => {
                if (event.key === 'Enter') saveDeviceName();
                if (event.key === 'Escape') { event.stopPropagation(); cancelDeviceNameEdit(); }
              }} />
            <Button className="brauhaus-button brauhaus-button-secondary" disabled={isUpdatingDisplayName} aria-label="Sensor-Alias speichern" onClick={saveDeviceName}><CheckIcon fontSize="small" /></Button>
            <DialogCancelButton disabled={isUpdatingDisplayName} label="Bearbeiten abbrechen" onClick={cancelDeviceNameEdit} />
          </div> : <>
            <strong>{name}</strong>
            <Button className="brauhaus-button brauhaus-button-secondary" aria-label="Sensor-Alias bearbeiten" onClick={() => {
              setDeviceNameDraft(assignedDevice.displayName ?? assignedDevice.deviceName ?? '');
              setEditingDeviceName(true);
            }}><EditIcon fontSize="small" /></Button>
          </>}
        </div>
        {editingDeviceName && assignedDevice.displayName && <Button className="brauhaus-button brauhaus-button-secondary"
          disabled={isUpdatingDisplayName} onClick={() => {
            setDeviceNameError('');
            props.updateDeviceDisplayName(assignedDevice.deviceUid, brewId, null);
          }}>Technischen Namen verwenden</Button>}
        {editingDeviceName && (deviceNameError || displayNameRequestError) &&
          <p className="fermentation-error" role="alert">{deviceNameError || displayNameRequestError}</p>}
        <dl className="fermentation-detail-fields">
          <div><dt>Verbindung</dt><dd>{connectionLabel}</dd></div>
          <div><dt>Messung</dt><dd>{(runtime && runtimeLabels[runtime]) || 'Unbekannt'}</dd></div>
          <div><dt>Firmwareversion</dt><dd>{assignedDevice.firmwareVersion ?? 'Unbekannt'}</dd></div>
          {assignedAt && Number.isFinite(Date.parse(assignedAt)) && <div><dt>Zugeordnet seit</dt><dd>{dateFormat.format(new Date(assignedAt))}</dd></div>}
        </dl>
        <div className="fermentation-sensor-dialog-actions">
          {supportsTemperatureRequest && <Button className="brauhaus-button brauhaus-button-secondary"
            title="Temperatur jetzt messen" disabled={!canRequestTemperature} onClick={() => props.requestTemperature(brewId, assignedDevice.deviceUid)}>
            {isRequestingTemperature ? <CircularProgress size={18} color="inherit" /> : <RefreshIcon fontSize="small" />}
            Temperatur jetzt messen
          </Button>}
          {canManageAssignment && <Button className="brauhaus-button brauhaus-button-secondary" disabled={isUnassigning}
            onClick={() => setUnassignConfirmationOpen(true)}>{isUnassigning ? 'Wird getrennt …' : 'Sensor trennen'}</Button>}
        </div>
        {props.temperatureRequestError && <p className="fermentation-error" role="alert">{props.temperatureRequestError}</p>}
      </> : <>
        <p>Kein Sensor zugeordnet.</p>
        {canManageAssignment && (freeDevices.length === 0 ? <p className="fermentation-empty">Kein freier Sensor verfügbar.</p>
          : <div className="fermentation-assignment-controls">
            <label className="brauhaus-form-field"><span className="brauhaus-form-field__label">Sensor auswählen</span>
              <select className="brauhaus-form-control" value={selectedDeviceUid} disabled={isAssigning}
                onChange={event => setSelectedDeviceUid(event.target.value)}>
                <option value="">Bitte auswählen</option>
                {freeDevices.map(device => {
                  const status = currentSnapshot ? props.freeDeviceStatuses?.[device.deviceUid] : undefined;
                  return <option key={device.deviceUid} value={device.deviceUid}>
                    {device.displayName ?? device.deviceName ?? status?.deviceName ?? 'Unbenannter Sensor'} · {connection(status).label}
                  </option>;
                })}
              </select>
            </label>
            <Button className="brauhaus-button brauhaus-button-primary" disabled={!freeDevices.some(device => device.deviceUid === selectedDeviceUid) || isAssigning}
              onClick={() => props.assign(selectedDeviceUid, brewId)}>{isAssigning ? 'Wird zugewiesen …' : 'Sensor zuweisen'}</Button>
          </div>)}
      </>}
      {props.assignmentError && <p className="fermentation-error" role="alert">Der Sensor konnte nicht zugeordnet werden. {props.assignmentError}</p>}
      {props.unassignmentError && <p className="fermentation-error" role="alert">Der Sensor konnte nicht getrennt werden. {props.unassignmentError}</p>}
    </AppDialog>
    <ModalDialog type={DialogType.CONFIRM} open={unassignConfirmationOpen} header="Sensor trennen?"
      content={'Der Sensor wird von diesem Bier getrennt und die laufende Messsession beendet.\nBereits gespeicherte Messwerte bleiben erhalten.'}
      confirmLabel="Sensor trennen" showCancelButton actionsDisabled={isUnassigning}
      onCancel={() => setUnassignConfirmationOpen(false)}
      onConfirm={() => {
        setUnassignConfirmationOpen(false);
        if (assignedDevice && canManageAssignment && !isUnassigning) props.unassign(assignedDevice.deviceUid, brewId);
      }} />
  </>;
};

const mapState = ({fermentationReducer: state}: RootState, {brewId}: OwnProps) => {
  const devices = state.byBrewId[brewId]?.devices ?? emptyDevices;
  const assignedDevice = assignedDeviceForBeer(devices, brewId);
  return {
    devices,
    assignedDevice,
    assignedGatewayStatus: assignedDevice && state.sensorsByDeviceUid[assignedDevice.deviceUid],
    freeDeviceStatuses: assignedDevice || devices.length === 0 ? undefined : state.sensorsByDeviceUid,
    gatewayConnected: state.gatewayConnected,
    gatewaySnapshotReady: state.gatewaySnapshotReady,
    assigning: state.assigningDeviceIds,
    unassigning: state.unassigningDeviceIds,
    updatingDeviceDisplayNames: state.updatingDeviceDisplayNameIds,
    deviceDisplayNameErrors: state.deviceDisplayNameErrors,
    temperatureRequests: state.temperatureRequests,
    temperatureRequestError: state.temperatureRequestErrors[brewId],
    assignmentError: state.assignmentErrors[brewId],
    unassignmentError: state.unassignmentErrors[brewId],
  };
};

export default connect(mapState, {
  assign: FermentationActions.assignDevice,
  unassign: FermentationActions.unassignDevice,
  updateDeviceDisplayName: FermentationActions.updateDeviceDisplayName,
  requestTemperature: FermentationActions.requestTemperature,
})(FermentationSensorControlView);
