import { useCallback, type PointerEvent } from "react";

export function useCursorSpotlight() {
  const onPointerMove = useCallback((e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === "touch") return;
    const target = e.currentTarget;
    const rect = target.getBoundingClientRect();
    target.style.setProperty("--spot-x", `${e.clientX - rect.left}px`);
    target.style.setProperty("--spot-y", `${e.clientY - rect.top}px`);
  }, []);

  return { onPointerMove };
}
