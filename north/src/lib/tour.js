/** Starts North's guided tour from anywhere (the footer's "Take the tour"). */
export const START_TOUR_EVENT = "north:start-tour";
export const startTour = () => window.dispatchEvent(new Event(START_TOUR_EVENT));
