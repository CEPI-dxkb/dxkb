/**
 * A full page load to `destination`. Sign-in used to end this way everywhere;
 * it is a module of its own so tests can mock the navigation jsdom cannot do.
 */
export function hardNavigate(destination: string): void {
  window.location.replace(destination);
}
