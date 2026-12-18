import { useEffect, type RefObject } from "react";

export function usePendingOpenDismissal(
  buttonRef: RefObject<HTMLElement | null>,
  pendingOpen: boolean,
  onCancel: () => void,
): void {
  useEffect(() => {
    if (!pendingOpen) return;

    if (
      document.activeElement === null ||
      document.activeElement === document.body
    ) {
      buttonRef.current?.focus({ preventScroll: true });
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCancel();
      }
    };

    const cancelOutsideButton = (event: Event) => {
      if (
        buttonRef.current &&
        event.target instanceof Node &&
        !buttonRef.current.contains(event.target)
      ) {
        onCancel();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", cancelOutsideButton);
    document.addEventListener("focusin", cancelOutsideButton);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", cancelOutsideButton);
      document.removeEventListener("focusin", cancelOutsideButton);
    };
  }, [buttonRef, pendingOpen, onCancel]);
}
