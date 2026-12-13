import type {SvgIconComponent} from '@mui/icons-material';
import PaletteOutlined from '@mui/icons-material/PaletteOutlined';
import NotificationsNoneOutlined from '@mui/icons-material/NotificationsNoneOutlined';
import SensorsOutlined from '@mui/icons-material/SensorsOutlined';
import ThermostatOutlined from '@mui/icons-material/ThermostatOutlined';
import DeviceThermostatOutlined from '@mui/icons-material/DeviceThermostatOutlined';
import ScienceOutlined from '@mui/icons-material/ScienceOutlined';
import WaterDropOutlined from '@mui/icons-material/WaterDropOutlined';
import PrecisionManufacturingOutlined from '@mui/icons-material/PrecisionManufacturingOutlined';
import HealthAndSafetyOutlined from '@mui/icons-material/HealthAndSafetyOutlined';
import VolumeUpOutlined from '@mui/icons-material/VolumeUpOutlined';
import NotificationsActiveOutlined from '@mui/icons-material/NotificationsActiveOutlined';
import CodeOutlined from '@mui/icons-material/CodeOutlined';
import type {SettingsArea} from '../../../utils/settingsRoutes';

interface Entry {
    id: SettingsArea;
    title: string;
    description: string;
    icon: SvgIconComponent;
    wide?: boolean;
    separateCards?: boolean;
}

export const settingsNavigation: {title: string; entries: Entry[]}[] = [
    {title: 'Allgemein', entries: [
        {id: 'appearance', title: 'Oberfläche', description: 'Darstellung und Funktionsumfang dieses Browsers.', icon: PaletteOutlined},
        {id: 'notifications', title: 'Benachrichtigungen', description: 'Systemmeldungen und Push-Hinweise aus der Brausteuerung.', icon: NotificationsNoneOutlined, separateCards: true},
    ]},
    {title: 'Brauanlage', entries: [
        {id: 'status', title: 'Systemstatus', description: 'Verbindung und Live-Diagnose der Brausteuerung.', icon: SensorsOutlined},
        {id: 'temperatureControl', title: 'Temperaturregelung', description: 'Schaltgrenzen für Einmaischwasser und Maische. Gespeicherte Werte gelten ab dem nächsten Brauvorgang.', icon: ThermostatOutlined, wide: true, separateCards: true},
        {id: 'sensors', title: 'Temperatursensoren', description: 'Messwerte prüfen und Prozess- sowie Umgebungssensor zuordnen.', icon: DeviceThermostatOutlined, separateCards: true},
        {id: 'calibration', title: 'Temperaturkalibrierung', description: 'Wasser ohne Rezept vermessen und Heizzyklen auswerten.', icon: ScienceOutlined, wide: true, separateCards: true},
        {id: 'waterFilling', title: 'Wasserfüllung', description: 'Durchflusssensor und Impulszählung der automatischen Wasserfüllung.', icon: WaterDropOutlined},
        {id: 'agitator', title: 'Rührwerk', description: 'Persistente Standardwerte der Brausteuerung.', icon: PrecisionManufacturingOutlined},
        {id: 'safety', title: 'Sicherheit', description: 'Überwachung der Heizung und Zeitgrenzen im Brauprozess.', icon: HealthAndSafetyOutlined},
        {id: 'audio', title: 'Audio', description: 'Lautsprecher, Signalintervalle und Soundtests der Brausteuerung.', icon: VolumeUpOutlined},
    ]},
    {title: 'Gärung', entries: [
        {id: 'fermentation', title: 'Gärungsbenachrichtigungen', description: 'Zeitpunkte für Hinweise zu geplanten Gärungsaktionen.', icon: NotificationsActiveOutlined},
    ]},
    {title: 'System', entries: [
        {id: 'services', title: 'Systemdienste', description: 'Weboberflächen der Systemkomponenten. Leere Felder entfernen den Link.', icon: SensorsOutlined},
        {id: 'development', title: 'Entwicklung', description: 'Zusätzliche Funktionen für Entwicklung und Tests.', icon: CodeOutlined},
    ]},
];

export const settingsEntries = settingsNavigation.flatMap(group => group.entries);
