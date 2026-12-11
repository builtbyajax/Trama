import { createContext } from "react";

/** The topbar hosts notices emitted by nested pages. */
export const NoticeHostContext = createContext<HTMLElement | null>(null);
