export const OPEN_SEARCH_EVENT = "north:open-search";

/** Opens the ⌘K search palette from anywhere (navbar button, landing page). */
export const openSearch = () => window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
