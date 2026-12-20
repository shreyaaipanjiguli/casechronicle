import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";

const STORAGE_KEY = "casechronicle_ui_mode";

interface ExpertModeContextValue {
  isExpert: boolean;
  mode: "simple" | "expert";
  setMode: (mode: "simple" | "expert") => void;
  toggleMode: () => void;
}

const ExpertModeContext = createContext<ExpertModeContextValue>({
  isExpert: false,
  mode: "simple",
  setMode: () => {},
  toggleMode: () => {},
});

function readStoredMode(): "simple" | "expert" {
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    return val === "expert" ? "expert" : "simple";
  } catch {
    return "simple";
  }
}

export function ExpertModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<"simple" | "expert">(() =>
    readStoredMode()
  );

  const setMode = useCallback((next: "simple" | "expert") => {
    setModeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => {
      const next = prev === "simple" ? "expert" : "simple";
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  }, []);

  return (
    <ExpertModeContext.Provider
      value={{
        isExpert: mode === "expert",
        mode,
        setMode,
        toggleMode,
      }}
    >
      {children}
    </ExpertModeContext.Provider>
  );
}

export function useExpertMode(): ExpertModeContextValue {
  return useContext(ExpertModeContext);
}
