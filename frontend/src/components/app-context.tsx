import { createContext, useContext } from "react";
import type { SaveMode } from "../lib/types";

export interface CaptureOptions {
  personIds?: string[];
  text?: string;
  /** Abre direto a revisão de uma interpretação pendente. */
  extractionId?: string;
  /** Chamado depois de salvar (memória criada ou perfil atualizado). */
  onSaved?: (result: { memoryId: string | null }) => void;
}

export interface AppActions {
  openCapture: (options?: CaptureOptions) => void;
  openChat: (options?: { personId?: string; prompt?: string; saveMode?: SaveMode }) => void;
  openSearch: () => void;
}

export const AppActionsContext = createContext<AppActions>({
  openCapture: () => {},
  openChat: () => {},
  openSearch: () => {},
});

export const useAppActions = () => useContext(AppActionsContext);
