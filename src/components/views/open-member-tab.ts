/**
 * Opens one destination in a new tab cut off from this page (`opener = null`),
 * reporting a blocked pop-up through `onError` instead of failing silently.
 * Call it inside the click: browsers only treat a synchronous `window.open` as
 * user-initiated.
 */
export function openMemberTab(
  href: string,
  label: string,
  onError: (message: string) => void,
): void {
  const resultsWindow = window.open(href, "_blank");
  if (!resultsWindow) {
    onError(`Allow pop-ups to open the selected ${label}.`);
    return;
  }
  resultsWindow.opener = null;
}
