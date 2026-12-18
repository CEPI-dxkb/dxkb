"use client";

import { useEffect, useRef, type RefObject } from "react";

/** On the document, so a focus can tell a press from a key wherever either happened. */
export function usePressedLast(): RefObject<boolean> {
  const pressedLast = useRef(false);
  useEffect(() => {
    const press = () => {
      pressedLast.current = true;
    };
    const key = () => {
      pressedLast.current = false;
    };
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("keydown", key, true);
    };
  }, []);
  return pressedLast;
}
