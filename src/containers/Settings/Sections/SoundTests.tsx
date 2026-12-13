import React from 'react';
import {SOUND_LABELS, SOUND_TYPES, SoundType} from '../../../enums/eSoundType';

export function SoundTests({soundPlaying, soundError, disabled, testSound}: {
    soundPlaying: SoundType | null; soundError: string | null; disabled: boolean; testSound: (sound: SoundType) => void;
}) {
    return (
    <div className="sound-tools">
        <div className="sound-tools-header">
            <h3>Soundtests</h3>
            <p>Signaltöne der Brausteuerung prüfen.</p>
        </div>
        {soundError && <p className="settings-error" role="alert">{soundError}</p>}
        <div className="sound-list">
            {SOUND_TYPES.map((sound) => (
                <div className="sound-row" key={sound}>
                    <span>{SOUND_LABELS[sound]}</span>
                    <button className="settings-secondary sound-test-button" type="button" onClick={() => testSound(sound)} disabled={soundPlaying !== null || disabled} aria-label={`${SOUND_LABELS[sound]} testen`}>
                        {soundPlaying === sound ? 'Wird abgespielt…' : 'Testen'}
                    </button>
                </div>
            ))}
        </div>
    </div>
    );
}
