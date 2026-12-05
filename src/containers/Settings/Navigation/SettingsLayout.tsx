import React, {useEffect, useRef, useState} from 'react';
import MenuIcon from '@mui/icons-material/Menu';
import Tooltip from '@mui/material/Tooltip';
import {SettingsArea, settingsPaths} from '../../../utils/settingsRoutes';
import {SettingsSection, SettingsStatus, SettingsStatusIndicator, settingsStatusLabels} from '../components/SettingsSection';
import {settingsEntries, settingsNavigation} from './settingsNavigation';

const preferenceKey = 'brauhaus.settingsNavigationCollapsed';
const mobileQuery = '(max-width: 767px)';
const compactQuery = '(min-width: 768px) and (max-width: 1100px)';

function useMedia(query: string) {
    const [matches, setMatches] = useState(() => window.matchMedia?.(query)?.matches ?? false);
    useEffect(() => {
        const media = window.matchMedia?.(query);
        const update = () => setMatches(Boolean(media?.matches));
        media?.addEventListener?.('change', update);
        return () => media?.removeEventListener?.('change', update);
    }, [query]);
    return matches;
}

export function SettingsLayout({active, select, statuses, message, renderArea}: {
    active: SettingsArea;
    select: (area: SettingsArea) => void;
    statuses: Partial<Record<SettingsArea, SettingsStatus[]>>;
    message: string | null;
    renderArea: (area: SettingsArea) => React.ReactNode;
}) {
    const mobile = useMedia(mobileQuery);
    const compact = useMedia(compactQuery);
    const [collapsed, setCollapsed] = useState(() => {
        try { return localStorage.getItem(preferenceKey) === 'true'; } catch { return false; }
    });
    const [tabletOverride, setTabletOverride] = useState<boolean>();
    const [mobileOpen, setMobileOpen] = useState(false);
    const visited = useRef(new Set<SettingsArea>());
    visited.current.add(active);
    const toggle = useRef<HTMLButtonElement>(null);
    const links = useRef<HTMLElement>(null);
    const content = useRef<HTMLDivElement>(null);
    const focusContent = useRef(false);
    const drawerOpen = mobile && mobileOpen;
    const iconsOnly = !mobile && (compact ? tabletOverride ?? true : collapsed);
    const currentEntry = settingsEntries.find(entry => entry.id === active);
    const navHidden = mobile && !drawerOpen;

    useEffect(() => {
        if (drawerOpen) links.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
    }, [drawerOpen]);

    useEffect(() => {
        if (content.current) content.current.scrollTop = 0;
    }, [active]);

    useEffect(() => {
        if (focusContent.current) {
            content.current?.querySelector<HTMLElement>('.settings-panel:not([aria-hidden]) h1')?.focus();
            focusContent.current = false;
        }
    }, [active, drawerOpen]);

    const toggleNavigation = () => {
        if (mobile) {
            setMobileOpen(!mobileOpen);
        } else if (compact) {
            setTabletOverride(!iconsOnly);
        } else {
            setCollapsed(!collapsed);
            try { localStorage.setItem(preferenceKey, String(!collapsed)); } catch {}
        }
    };

    return <div className={`settings-page${iconsOnly ? ' settings-page--compact' : ''}${drawerOpen ? ' settings-page--drawer' : ''}`}
        onKeyDown={event => {
            if (event.key === 'Escape' && drawerOpen) {
                event.preventDefault();
                setMobileOpen(false);
                toggle.current?.focus();
            }
        }}>
        <aside className="settings-sidebar">
            <div className="settings-sidebar-header">
                <button ref={toggle} type="button" className="settings-menu-toggle"
                    aria-label={(mobile ? drawerOpen : !iconsOnly) ? 'Einstellungsnavigation einklappen' : 'Einstellungsnavigation ausklappen'}
                    aria-expanded={mobile ? drawerOpen : !iconsOnly} aria-controls="settings-navigation"
                    onClick={toggleNavigation}><MenuIcon aria-hidden="true"/></button>
                <span className="settings-sidebar-title">Einstellungen</span>
                <span className="settings-mobile-current">{currentEntry?.title}</span>
            </div>
            <nav id="settings-navigation" ref={links} className="settings-navigation"
                aria-label="Einstellungsbereiche" hidden={navHidden}>
                {settingsNavigation.map(group => <div key={group.title} className="settings-nav-group" role="group" aria-label={group.title}>
                    <div className="settings-category" aria-hidden="true">{group.title}</div>
                    {group.entries.map(({id, title, icon: Icon}) => {
                        const indicators = statuses[id] ?? [];
                        const label = [title, ...indicators.map(status => settingsStatusLabels[status])].join(' · ');
                        return <Tooltip key={id} title={label} placement="right" disableTouchListener>
                            <a className="settings-nav-link" href={settingsPaths[id]} aria-current={active === id ? 'page' : undefined}
                                aria-label={label} onClick={event => {
                                    if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
                                    event.preventDefault();
                                    focusContent.current = active !== id || drawerOpen;
                                    setMobileOpen(false);
                                    select(id);
                                }}>
                                <Icon aria-hidden="true"/>
                                <span className="settings-nav-label">{title}</span>
                                <span className="settings-nav-indicators" aria-hidden="true">
                                    {indicators.map(status => <SettingsStatusIndicator key={status} status={status} compact/>)}
                                </span>
                            </a>
                        </Tooltip>;
                    })}
                </div>)}
            </nav>
        </aside>
        <div ref={content} className="settings-content" aria-hidden={drawerOpen || undefined}>
            <div className="settings-panel-frame">
                {message && <div className="settings-message" role="status">{message}</div>}
                {settingsEntries.filter(entry => visited.current.has(entry.id)).map(entry =>
                    <div key={entry.id} className={`settings-panel${entry.wide ? ' settings-panel--wide' : ''}`}
                        aria-hidden={entry.id !== active || undefined} data-inactive={entry.id !== active || undefined}>
                        <SettingsSection title={entry.title} description={entry.description} statuses={statuses[entry.id] ?? []} separateCards={entry.separateCards}>
                            {renderArea(entry.id)}
                        </SettingsSection>
                    </div>)}
            </div>
        </div>
    </div>;
}
