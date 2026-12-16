import axios from 'axios';
import { ProductionRepository } from './ProductionRepository';
import { ConfirmStates } from '../enums/eConfirmStates';
import { MashAgitatorStates } from '../model/MashAgitator';
import { ToggleState } from '../enums/eToggleState';

jest.mock('axios');

const mockedAxios = axios as jest.Mocked<typeof axios>;

const canonicalStatus = {
  elapsedTime: 12,
  process: {state: 'ACTIVE'},
  currentStep: {index: 2, phase: 'RAST', mode: 'HEATING', name: 'Rast 1'},
  temperature: {current: 61, target: 64},
  waiting: {waitingFor: 'NONE', canConfirm: false},
  error: {},
};

describe('ProductionRepository API method/path usage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedAxios.get.mockResolvedValue({ status: 200, data: 42, statusText: 'OK' } as any);
    mockedAxios.post.mockResolvedValue({ status: 200, data: {}, statusText: 'OK' } as any);
    mockedAxios.put.mockResolvedValue({ status: 200, data: {}, statusText: 'OK' } as any);
    mockedAxios.delete.mockResolvedValue({ status: 200, data: {}, statusText: 'OK' } as any);
  });

  it('aborts a status request when its observing fallback is stopped', async () => {
    const controller = new AbortController();
    let signal!: AbortSignal;
    mockedAxios.get.mockImplementationOnce((_url: any, config: any) => {
      signal = config.signal;
      return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    });
    const result = ProductionRepository.getBrewingStatus(8000, controller.signal);
    controller.abort();
    expect(signal.aborted).toBe(true);
    expect((await result).available.isBackenAvailable).toBe(false);
  });

  it('serializes a rapid stop after an in-flight fill start and sends its mode', async () => {
    let completeStart!: (value: any) => void;
    mockedAxios.post.mockImplementationOnce(() => new Promise(resolve => {completeStart = resolve;}));
    const starting = ProductionRepository.fillWaterAutomatic(9, 'SPARGE');
    const stopping = ProductionRepository.stopWaterFilling();
    expect(mockedAxios.post).toHaveBeenCalledTimes(1);
    expect(mockedAxios.post).toHaveBeenCalledWith(expect.stringContaining('FillWaterAutomatic:9'), {mode: 'SPARGE'}, expect.objectContaining({timeout: 8000}));
    completeStart({status: 200});
    await starting;
    await stopping;
    expect(mockedAxios.post).toHaveBeenLastCalledWith(expect.stringContaining('FillWaterStop:""'), undefined, expect.objectContaining({timeout: 8000}));
  });

  it('preserves lifecycle and error metadata in normalized water status', async () => {
    const status = {filledLiters: 0, targetLiters: 9, openClose: false, fillId: 'fill-1', mode: 'SPARGE', state: 'ERROR', reason: 'START_FAILED', error: 'flow interrupt failed'};
    mockedAxios.get.mockResolvedValueOnce({status: 200, data: status});
    await expect(ProductionRepository.getWaterStatus()).resolves.toEqual(status);
  });

  it('uses the recovery command endpoints with the normal BrewingData', async () => {
    const brewingData = {beerId: 'beer-1', plannedVolume: 25, plannedBrewhouseEfficiency: 70,
      MashdownTemperature: 76, MashupTemperature: 52, CookingTemperature: 99, CookingTime: 60, Rasten: []};
    await ProductionRepository.resumeBrewRecovery(brewingData);
    await ProductionRepository.discardBrewRecovery();
    expect(mockedAxios.post).toHaveBeenCalledWith(expect.stringContaining('/BrewRecovery/Resume'), brewingData, expect.objectContaining({timeout: expect.any(Number)}));
    expect(mockedAxios.delete).toHaveBeenCalledWith(expect.stringContaining('/BrewRecovery'), expect.objectContaining({timeout: expect.any(Number)}));
    expect(mockedAxios.post).not.toHaveBeenCalledWith(expect.stringContaining('/Recipe/'), expect.anything());
  });

  it('uses the agitator detail/config and pause/resume contracts', async () => {
    const detail = {config: {mode: 'AUTOMATIC', speedPercent: 36, runningMinutes: 2, breakMinutes: 7}, inputs: {heatingActive: false}, runtime: {paused: false, desiredOperation: 'INTERVAL', actualOutputOn: false}};
    mockedAxios.get.mockResolvedValueOnce({status: 200, data: detail} as any);
    await expect(ProductionRepository.getAgitatorStatus()).resolves.toEqual(detail);
    await expect(ProductionRepository.setAgitatorConfig(detail.config as any)).resolves.toBeUndefined();
    await ProductionRepository.pauseAgitator();
    await ProductionRepository.resumeAgitator();

    expect(mockedAxios.get).toHaveBeenCalledWith(expect.stringContaining('/Agitator/Status'));
    expect(mockedAxios.put).toHaveBeenCalledWith(expect.stringContaining('/Agitator/Config'), detail.config);
    expect(mockedAxios.post).toHaveBeenCalledWith(expect.stringContaining('/Agitator/Pause'));
    expect(mockedAxios.post).toHaveBeenCalledWith(expect.stringContaining('/Agitator/Resume'));
  });

  it('uses POST only for concrete confirm actions', async () => {
    mockedAxios.post.mockResolvedValueOnce({status: 200, data: canonicalStatus} as any);
    await ProductionRepository.confirm(ConfirmStates.IODINE);

    expect(mockedAxios.post).toHaveBeenCalledWith(expect.stringContaining('/Confirm/Iodine'), undefined, expect.objectContaining({timeout: 8000}));
    expect(mockedAxios.post).not.toHaveBeenCalledWith(expect.stringContaining('/Confirm/Wait'));
    expect(mockedAxios.get).not.toHaveBeenCalledWith(expect.stringContaining('/Confirm/'));
  });

  it('normalizes and returns canonical process status from workflow mutations', async () => {
    mockedAxios.post.mockResolvedValue({status: 200, data: canonicalStatus} as any);

    await expect(ProductionRepository.confirm(ConfirmStates.IODINE)).resolves.toMatchObject({process: {state: 'ACTIVE'}, currentStep: {index: 2}});
    await expect(ProductionRepository.startBrewing()).resolves.toMatchObject({process: {state: 'ACTIVE'}, currentStep: {index: 2}});
    await expect(ProductionRepository.nextProcedureStep()).resolves.toMatchObject({process: {state: 'ACTIVE'}, currentStep: {index: 2}});
  });

  it('uses POST for decoction confirm action', async () => {
    await ProductionRepository.confirm(ConfirmStates.DECOCTION);
    expect(mockedAxios.post).toHaveBeenCalledWith(expect.stringContaining('/Confirm/Decoction'), undefined, expect.objectContaining({timeout: 8000}));
  });

  it('uses POST /Confirm/DecoctionReturned for the decoction return confirmation', async () => {
    await ProductionRepository.confirm(ConfirmStates.DECOCTION_RETURNED);
    expect(mockedAxios.post).toHaveBeenCalledWith(expect.stringContaining('/Confirm/DecoctionReturned'), undefined, expect.objectContaining({timeout: 8000}));
  });

  it('rejects when the confirm request fails', async () => {
    const error = new Error('network unavailable');
    mockedAxios.post.mockRejectedValueOnce(error);

    await expect(ProductionRepository.confirm(ConfirmStates.IODINE)).rejects.toBe(error);
  });

  it('uses POST for command-based state changes', async () => {
    await ProductionRepository.startBrewing();
    await ProductionRepository.fillWaterAutomatic(15);
    await ProductionRepository.setAgitatorSpeed(22);

    expect(mockedAxios.post).toHaveBeenCalledWith(expect.stringContaining('/Command/StartBrewing:""'), undefined, expect.objectContaining({timeout: 8000}));
    expect(mockedAxios.post).toHaveBeenCalledWith(expect.stringContaining('/Command/FillWaterAutomatic:15'), undefined, expect.objectContaining({timeout: 8000}));
    expect(mockedAxios.post).toHaveBeenCalledWith(expect.stringContaining('/Command/Speed:22'));
  });

  it('sends the namespace socket id only when starting a brew with a connected socket', async () => {
    await ProductionRepository.startBrewing('socket-123');

    expect(mockedAxios.post).toHaveBeenCalledWith(
      expect.stringContaining('/Command/StartBrewing:""'),
      undefined,
      expect.objectContaining({headers: {'X-Socket-ID': 'socket-123'}, timeout: 8000})
    );
  });

  it('keeps heater commands as no-value aliases', async () => {
    await ProductionRepository.toggleHeater(ToggleState.ON);
    await ProductionRepository.toggleHeater(ToggleState.OFF);

    expect(mockedAxios.post).toHaveBeenCalledWith(expect.stringContaining('/Command/TurnOn'));
    expect(mockedAxios.post).toHaveBeenCalledWith(expect.stringContaining('/Command/TurnOff'));
    expect(mockedAxios.post).not.toHaveBeenCalledWith(expect.stringContaining('/Command/TurnOn:""'));
    expect(mockedAxios.post).not.toHaveBeenCalledWith(expect.stringContaining('/Command/TurnOff:""'));
  });

  it('uses POST /next for next procedure step', async () => {
    await ProductionRepository.nextProcedureStep();

    expect(mockedAxios.post).toHaveBeenCalledWith(expect.stringContaining('/next'), undefined, expect.objectContaining({timeout: 8000}));
    expect(mockedAxios.get).not.toHaveBeenCalledWith(expect.stringContaining('/Command/next'));
  });



  it('loads control diagnostics from GET /diag', async () => {
    mockedAxios.get.mockResolvedValueOnce({ status: 200, data: { version: 'v1.2.3' }, statusText: 'OK' } as any);

    const result = await ProductionRepository.getDiagnosticVersion();

    expect(result).toBe('v1.2.3');
    expect(mockedAxios.get).toHaveBeenCalledWith(expect.stringContaining('/diag'));
  });

  it('keeps safe reads on GET', async () => {
    mockedAxios.get.mockResolvedValueOnce({ status: 200, data: { filledLiters: 3, targetLiters: 15, openClose: true }, statusText: 'OK' } as any);
    await ProductionRepository.getWaterStatus();
    await ProductionRepository.getBrewingStatus();
    await ProductionRepository.checkIsBackendAvailable();

    expect(mockedAxios.get).toHaveBeenCalledWith(expect.stringContaining('/WaterStatus'), expect.objectContaining({timeout: expect.any(Number)}));
    expect(mockedAxios.get).toHaveBeenCalledWith(expect.stringContaining('/Status/'), expect.objectContaining({timeout: expect.any(Number)}));
    expect(mockedAxios.get).toHaveBeenCalledWith(expect.stringContaining('/Available/'), expect.objectContaining({timeout: 8000}));
  });

  it('loads the typed BrewSession from GET /BrewSession and propagates failures', async () => {
    const session = {beerId: 'beer-1', plannedVolume: 25, plannedBrewhouseEfficiency: 61};
    mockedAxios.get.mockResolvedValueOnce({status: 200, data: session} as any);
    await expect(ProductionRepository.getBrewSession()).resolves.toEqual(session);
    expect(mockedAxios.get).toHaveBeenCalledWith(expect.stringContaining('/BrewSession'), expect.objectContaining({timeout: 8000}));

    const error = new Error('HTTP 404');
    mockedAxios.get.mockRejectedValueOnce(error);
    await expect(ProductionRepository.getBrewSession()).rejects.toBe(error);
  });

  it('does not import realtime alarms into the brewing status response', async () => {
    const alarms = [{type: 'EQUIPMENT_ALARM', active: true}];
    mockedAxios.get.mockResolvedValueOnce({status: 200, data: {alarms}, statusText: 'OK'} as any);

    const result = await ProductionRepository.getBrewingStatus();

    expect(result.brewingStatus).not.toHaveProperty('alarms');
  });

  it('treats a legacy empty response as missing status without reporting an HTTP outage', async () => {
    mockedAxios.get.mockResolvedValueOnce({status: 200, data: '', statusText: 'OK'} as any);
    expect(await ProductionRepository.getBrewingStatus()).toEqual({
      available: {isBackenAvailable: true, statusText: 'OK'}, brewingStatus: undefined,
    });
  });

  it('uses canonical GET /temperatur/<alter> for temperature reads', async () => {
    mockedAxios.get.mockResolvedValueOnce({ status: 200, data: 67 } as any);

    const value = await ProductionRepository.getTemperature();

    expect(value).toBe(67);
    expect(mockedAxios.get).toHaveBeenCalledWith(expect.stringContaining('/temperatur/0'));
    expect(mockedAxios.get).not.toHaveBeenCalledWith(expect.stringContaining('/Command/Temperatur'));
  });

  it('keeps recipe submission as POST /Recipe/ and expects 201 success', async () => {
    mockedAxios.post.mockResolvedValueOnce({ status: 201 } as any);

    const result = await ProductionRepository.sendBrewingData({
      beerId: 'beer-1', plannedVolume: 20, plannedBrewhouseEfficiency: 60,
      MashdownTemperature: 76,
      MashupTemperature: 52,
      CookingTemperature: 100,
      CookingTime: 60,
      Rasten: []
    });

    expect(mockedAxios.post).toHaveBeenCalledWith(
      expect.stringContaining('/Recipe/'),
      expect.objectContaining({ CookingTime: 60 }),
      expect.objectContaining({timeout: 8000})
    );
    expect(result).toBe(true);
  });

  it('keeps executionMode in recipe payload', async () => {
    mockedAxios.post.mockResolvedValueOnce({ status: 201 } as any);
    await ProductionRepository.sendBrewingData({
      beerId: 'beer-1', plannedVolume: 20, plannedBrewhouseEfficiency: 60,
      MashdownTemperature: 76,
      MashupTemperature: 52,
      CookingTemperature: 100,
      CookingTime: 60,
      Rasten: [{ type: 'Dickmaische führen', temperature: 64, executionMode: 'CONFIRMATION_HOLD' as any }]
    });
    expect(mockedAxios.post).toHaveBeenCalledWith(
      expect.stringContaining('/Recipe/'),
      expect.objectContaining({
        Rasten: expect.arrayContaining([
          expect.objectContaining({ executionMode: 'CONFIRMATION_HOLD' })
        ])
      }),
      expect.objectContaining({timeout: 8000})
    );
  });

  it('keeps agitator interval command as POST with JSON body', async () => {
    const state: MashAgitatorStates = {
      isTurnOn: true,
      rotationsPerMinute: 40,
      runningTime: 10,
      breakTime: 5,
      isIntervalTurnOn: true,
      isHeatingAndStirringTurnOn: false,
    };

    const result = await ProductionRepository.toggleAgitator(state);

    expect(mockedAxios.post).toHaveBeenCalledWith(
      expect.stringContaining('/Command/AgitatorInterval:""'),
      state
    );
    expect(result).toBe(true);
  });

  it('normalizes unavailable WaterStatus responses to the safe default object', async () => {
    mockedAxios.get.mockResolvedValueOnce({ status: 200, data: '', statusText: 'OK' } as any);
    await expect(ProductionRepository.getWaterStatus()).resolves.toEqual({ filledLiters: 0, targetLiters: 0, openClose: false });

    mockedAxios.get.mockRejectedValueOnce(new Error('offline'));
    await expect(ProductionRepository.getWaterStatus()).resolves.toEqual({ filledLiters: 0, targetLiters: 0, openClose: false });
  });


  it('normalizes the new WaterStatus contract without accepting legacy liters as current fill', async () => {
    mockedAxios.get.mockResolvedValueOnce({ status: 200, data: { filledLiters: 0.0286, targetLiters: 16.6, openClose: true }, statusText: 'OK' } as any);
    await expect(ProductionRepository.getWaterStatus()).resolves.toEqual({ filledLiters: 0.0286, targetLiters: 16.6, openClose: true });

    mockedAxios.get.mockResolvedValueOnce({ status: 200, data: { filledLiters: 'invalid', targetLiters: 16.6, openClose: true }, statusText: 'OK' } as any);
    await expect(ProductionRepository.getWaterStatus()).resolves.toEqual({ filledLiters: 0, targetLiters: 16.6, openClose: true });

    mockedAxios.get.mockResolvedValueOnce({ status: 200, data: { filledLiters: 0.0286, targetLiters: 'invalid', openClose: true }, statusText: 'OK' } as any);
    await expect(ProductionRepository.getWaterStatus()).resolves.toEqual({ filledLiters: 0.0286, targetLiters: 0, openClose: true });

    mockedAxios.get.mockResolvedValueOnce({ status: 200, data: { filledLiters: -1, targetLiters: -2 }, statusText: 'OK' } as any);
    await expect(ProductionRepository.getWaterStatus()).resolves.toEqual({ filledLiters: 0, targetLiters: 0, openClose: false });

    mockedAxios.get.mockResolvedValueOnce({ status: 200, data: { liters: 16.6, openClose: true }, statusText: 'OK' } as any);
    await expect(ProductionRepository.getWaterStatus()).resolves.toEqual({ filledLiters: 0, targetLiters: 0, openClose: true });
  });

  it('can reject WaterStatus failures when polling needs a controlled failure action', async () => {
    mockedAxios.get.mockRejectedValueOnce(new Error('timeout'));

    await expect(ProductionRepository.getWaterStatus(1234, true)).rejects.toThrow('timeout');
  });

  it('never turns a malformed successful HTTP observation into zero liters or a closed valve', async () => {
    mockedAxios.get.mockResolvedValueOnce({status: 200, data: null} as any);
    await expect(ProductionRepository.getWaterStatus(1234, true)).rejects.toThrow('Ungültiger Wasserstatus');
  });

  it('passes timeout and abort signal to long-running status reads', async () => {
    mockedAxios.get.mockResolvedValueOnce({ status: 200, data: {}, statusText: 'OK' } as any);

    await ProductionRepository.getBrewingStatus(1234);

    expect(mockedAxios.get).toHaveBeenCalledWith(
      expect.stringContaining('/Status/'),
      expect.objectContaining({
        signal: expect.any(AbortSignal),
        timeout: 1234,
      })
    );
  });

});
