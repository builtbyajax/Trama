import { useEffect, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";

const fadeTime = 100;
const settleTime = 240;

/** Keep the old results visible for the fade, then show placeholders while typing settles. */
export function useSearchTransition(query: string) {
  const reduceMotion = useReducedMotion();
  const [displayed, setDisplayed] = useState(query);
  const [loading, setLoading] = useState(false);
  const pending = !reduceMotion && Boolean(query) && query !== displayed;

  useEffect(() => {
    if (!pending) {
      setLoading(false);
      return;
    }
    const timer = window.setTimeout(() => setLoading(true), fadeTime);
    return () => window.clearTimeout(timer);
  }, [pending]);

  useEffect(() => {
    if (!pending) {
      setDisplayed(query);
      return;
    }
    const timer = window.setTimeout(() => setDisplayed(query), settleTime);
    return () => window.clearTimeout(timer);
  }, [pending, query]);

  return {
    displayedQuery: pending ? displayed : query,
    fading: pending && !loading,
    loading: pending && loading,
  };
}
