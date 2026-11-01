import { useState, type ReactNode } from "react";
import { useLocation, useViewTransitionState } from "react-router";

/**
 * Entrada de página. A decisão de animar é tomada uma única vez, quando a página monta:
 * se ela chegou por uma View Transition (portal ou navegação do menu), a própria transição
 * já faz a troca e não há fade extra — nem durante, nem depois que a transição termina.
 * Sem transição (ex.: links internos sem portal), um fade curto que nunca parte do zero.
 */
export function PageEnter({ children }: { children: ReactNode }) {
  const location = useLocation();
  const viaTransition = useViewTransitionState(location.pathname);
  const [animate] = useState(() => !viaTransition);
  return <div className={animate ? "page-enter" : undefined}>{children}</div>;
}
