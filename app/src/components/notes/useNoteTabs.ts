import { useEffect, useState } from "react";
import type { DocumentListing } from "../../lib/types";
import { store, stored } from "../../lib/storage";
import { tabsKey } from "./noteStorage";

/** The open notes, kept per project; tabs of notes gone from the folder close on their own. */
export function useNoteTabs(
  projectId: string,
  listing: DocumentListing | null,
) {
  const [savedTabs] = useState<string[] | null>(() => {
    try {
      const saved: unknown = JSON.parse(stored(tabsKey(projectId)) ?? "null");
      return Array.isArray(saved)
        ? saved.filter((t): t is string => typeof t === "string")
        : null;
    } catch {
      return null;
    }
  });
  const [initialTabs] = useState(() => savedTabs ?? []);
  const [tabs, setTabs] = useState(initialTabs);
  // Tabs of notes deleted or moved outside the app close on their own.
  useEffect(() => {
    if (!listing) return;
    setTabs((current) => {
      const kept = current.filter((t) => listing.notes.includes(t));
      return kept.length === current.length ? current : kept;
    });
  }, [listing]);
  useEffect(() => {
    // Persist an explicitly emptied tab list, but keep a first visit distinct.
    if (tabs !== initialTabs) store(tabsKey(projectId), JSON.stringify(tabs));
  }, [initialTabs, projectId, tabs]);
  return { tabs, setTabs, hasSavedTabs: savedTabs !== null };
}
