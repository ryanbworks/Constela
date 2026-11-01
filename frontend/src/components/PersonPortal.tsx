import clsx from "clsx";
import type { ReactNode } from "react";
import { useViewTransitionState } from "react-router";

/**
 * Portal estelar: durante a View Transition para (ou de volta do) perfil de uma pessoa,
 * marca este elemento como o par da transição. A estrela/avatar de origem se transforma
 * no avatar do perfil. Só o elemento da pessoa em transição recebe o nome, então nunca
 * há dois iguais na mesma tela.
 */
export function PersonPortal({ personId, children, className }: { personId: string; children: ReactNode; className?: string }) {
  const active = useViewTransitionState(`/pessoas/${personId}`);
  return (
    <span className={clsx("inline-flex rounded-full", className)} style={{ viewTransitionName: active ? "person-portal" : undefined }}>
      {children}
    </span>
  );
}
