/* Progress bubble wurde in den Header integriert.
 * Diese Datei bleibt als No-Op-Stub für Abwärtskompatibilität.
 */

export function createProgressBubble(_container, _segments, _onSelect) {
  return {
    markExplored() {},
    setActive() {},
    getExploredCount: () => 0,
  };
}
