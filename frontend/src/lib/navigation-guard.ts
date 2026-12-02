import {t} from "./i18n";
import { useLayoutEffect, useRef } from "react";

type Guard = { dirty: boolean; busy: boolean; preservedScope?:string };
const guards = new Map<object, Guard>();
export function allowNavigation(except?:object,preservedScope?:string): boolean {
  const values = [...guards.entries()].filter(([key,value])=>key!==except&&(!preservedScope||value.preservedScope!==preservedScope||value.busy)).map(([,value])=>value);
  if (values.some(v => v.busy)) {
    window.alert(t("An event operation is in progress. Wait for it to finish."));
    return false;
  }
  return !values.some(v => v.dirty) || window.confirm(t("Leave this editor? Local draft and review recovery may be available; unimported screenshots are not saved."));
}
function beforeUnload(event: BeforeUnloadEvent) {
  if ([...guards.values()].some(v => v.dirty || v.busy)) {
    event.preventDefault();
    event.returnValue = "";
  }
}
export function useNavigationGuard(dirty: boolean, busy: boolean,preservedScope?:string) {
  const token = useRef({});
  useLayoutEffect(() => {
    const key = token.current;
    guards.set(key, {dirty, busy,preservedScope});
    if (dirty || busy) window.addEventListener("beforeunload", beforeUnload);
    return () => {
      guards.delete(key);
      if (![...guards.values()].some(v => v.dirty || v.busy))
        window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [dirty, busy,preservedScope]);
  return (scope?:string)=>allowNavigation(token.current,scope);
}
