import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

// false in the server HTML and until React handles events on the page.
export const useReady = () => useSyncExternalStore(subscribe, () => true, () => false);
