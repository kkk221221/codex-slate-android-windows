import {
  createContext,
  useContext,
  useMemo,
  useReducer,
  type Dispatch,
  type PropsWithChildren,
} from "react";
import { sessionRuntimeReducer } from "./sessionRuntimeReducer";
import {
  createInitialSessionRuntimeState,
  type SessionRuntimeAction,
  type SessionRuntimeState,
} from "./sessionRuntimeTypes";

interface SessionRuntimeStoreValue {
  state: SessionRuntimeState;
  dispatch: Dispatch<SessionRuntimeAction>;
}

const SessionRuntimeStoreContext = createContext<SessionRuntimeStoreValue | null>(null);

export function SessionRuntimeStoreProvider({ children }: PropsWithChildren) {
  const [state, dispatch] = useReducer(
    sessionRuntimeReducer,
    undefined,
    createInitialSessionRuntimeState,
  );
  const value = useMemo(() => ({ state, dispatch }), [state, dispatch]);
  return (
    <SessionRuntimeStoreContext.Provider value={value}>
      {children}
    </SessionRuntimeStoreContext.Provider>
  );
}

export function useSessionRuntimeStore(): SessionRuntimeStoreValue {
  const store = useContext(SessionRuntimeStoreContext);
  if (!store) {
    throw new Error("useSessionRuntimeStore must be used within SessionRuntimeStoreProvider");
  }
  return store;
}

