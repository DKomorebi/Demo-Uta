declare global {
  interface Window {
    demoUtaPreferences?: Pick<Storage, "getItem" | "setItem">;
  }
}

export function preferenceStorage() {
  return window.demoUtaPreferences ?? window.localStorage;
}
