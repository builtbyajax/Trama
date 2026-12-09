import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, loadSnapshot, pollSnapshot } from "../lib/api";
import type { Snapshot } from "../lib/types";

/**
 * The data of every project, read when the app opens, every 5 s while the window is visible and
 * on `refresh`. `revision` grows when something changed (or on every forced refresh), for the
 * views that load their own data to read it again. `onLoaded` runs once, with the first read.
 */
export function useSnapshot(onLoaded: (snapshot: Snapshot) => void) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const snapshotRef = useRef<Snapshot | null>(null);
  const initialLoad = useRef(onLoaded);
  const version = useRef<string | null>(null);
  const request = useRef(0);
  const polling = useRef(false);
  const refresh = useCallback(async (force = true) => {
    if (!force && polling.current) return;
    const current = ++request.current;
    polling.current = true;
    try {
      const result =
        !snapshotRef.current && force
          ? { version: null, snapshot: await loadSnapshot() }
          : await pollSnapshot(force ? null : version.current);
      if (current !== request.current) return;
      version.current = result.version;
      const loaded = result.snapshot;
      setError(null);
      if (loaded) {
        const first = snapshotRef.current === null;
        snapshotRef.current = loaded;
        setSnapshot(loaded);
        setRevision((v) => v + 1);
        if (first) initialLoad.current(loaded);
      }
    } catch (e) {
      if (current === request.current) setError(errorMessage(e));
    } finally {
      if (current === request.current) polling.current = false;
    }
  }, []);
  useEffect(() => {
    let active = true;
    loadSnapshot()
      .then((loaded) => {
        if (active && snapshotRef.current === null) {
          snapshotRef.current = loaded;
          setSnapshot(loaded);
          onLoaded(loaded);
        }
      })
      .catch((e) => {
        if (active && snapshotRef.current === null) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh(false);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [refresh]);
  return { snapshot, error, revision, refresh };
}
