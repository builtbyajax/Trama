import { isMac } from "./shortcuts";

export const gestureModifiers = ["alt", "shift", "mod"] as const;
type GestureModifier = (typeof gestureModifiers)[number];

export type NavigationGestures = {
  navigationKey: GestureModifier;
  mode: "drag" | "swipe";
  boardKey: GestureModifier | "off";
};

const defaults: NavigationGestures = {
  navigationKey: "alt",
  mode: "drag",
  boardKey: "alt",
};

const isModifier = (value: unknown): value is GestureModifier =>
  gestureModifiers.some((key) => key === value);

export function gesturesConflict(value: NavigationGestures) {
  return value.mode === "swipe" && value.navigationKey === value.boardKey;
}

export function readNavigationGestures(
  saved: string | null,
): NavigationGestures {
  try {
    const raw = JSON.parse(saved ?? "null");
    const value: NavigationGestures = {
      navigationKey: isModifier(raw?.navigationKey)
        ? raw.navigationKey
        : defaults.navigationKey,
      mode:
        raw?.mode === "drag" || raw?.mode === "swipe"
          ? raw.mode
          : raw?.swipe === true && raw?.drag === false
            ? "swipe"
            : defaults.mode,
      boardKey:
        raw?.boardKey === "off" || isModifier(raw?.boardKey)
          ? raw.boardKey
          : defaults.boardKey,
    };
    return gesturesConflict(value) ? { ...value, mode: defaults.mode } : value;
  } catch {
    return defaults;
  }
}

export function gestureKeyHeld(
  event: Pick<MouseEvent, "altKey" | "shiftKey" | "metaKey" | "ctrlKey">,
  key: NavigationGestures["boardKey"],
) {
  return (
    key !== "off" &&
    event.altKey === (key === "alt") &&
    event.shiftKey === (key === "shift") &&
    event.ctrlKey === (key === "mod" && !isMac) &&
    event.metaKey === (key === "mod" && isMac)
  );
}
