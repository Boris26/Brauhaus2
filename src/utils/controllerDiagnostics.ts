/** Opt-in diagnostics with caller-controlled fields, never request bodies or session IDs. */
export function controllerDiagnostic(event: string, fields: Record<string, string | number | boolean | undefined> = {}): void {
  if (process.env.REACT_APP_COMMUNICATION_DIAGNOSTICS === 'true') {
    console.info('[controller-communication]', {event, ...fields});
  }
}
