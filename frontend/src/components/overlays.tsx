import clsx from "clsx";
import { X } from "lucide-react";
import { AlertDialog, Dialog, Toast } from "radix-ui";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Drawer } from "vaul";
import { useIsDesktop } from "../lib/hooks";
import { Button, IconButton } from "./ui";

// ------------------------------------------------------------ painel/sheet
interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "md" | "lg" | "xl";
}

/** No computador: diálogo centralizado. No celular: bottom sheet que se arrasta para fechar. */
export function Sheet({ open, onOpenChange, title, description, children, footer, size = "md" }: SheetProps) {
  const desktop = useIsDesktop();
  const width = size === "xl" ? "max-w-4xl" : size === "lg" ? "max-w-2xl" : "max-w-lg";

  if (desktop) {
    return (
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="overlay-fade fixed inset-0 z-50 bg-[var(--overlay)] backdrop-blur-[2px]" />
          <Dialog.Content
            className={clsx(
              "fixed left-1/2 top-[6vh] z-50 -translate-x-1/2 w-[calc(100vw-48px)] max-h-[88vh] flex flex-col",
              "dialog-pop rounded-panel bg-surface border border-line shadow-float focus:outline-none",
              width,
            )}
          >
            <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-3">
              <div className="min-w-0">
                <Dialog.Title className="text-[19px] font-semibold">{title}</Dialog.Title>
                {description ? (
                  <Dialog.Description className="text-text-2 text-[14.5px] mt-1">{description}</Dialog.Description>
                ) : (
                  <Dialog.Description className="sr-only">{title}</Dialog.Description>
                )}
              </div>
              <Dialog.Close asChild>
                <IconButton label="Fechar" size="sm">
                  <X className="size-4" aria-hidden />
                </IconButton>
              </Dialog.Close>
            </div>
            <div className="px-6 pb-5 overflow-y-auto">{children}</div>
            {footer && <div className="flex flex-wrap justify-end gap-2 px-6 py-4 border-t border-line-soft">{footer}</div>}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} repositionInputs>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-[var(--overlay)]" />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[94dvh] flex-col rounded-t-[18px] bg-surface border-t border-line focus:outline-none">
          <Drawer.Handle className="!mt-2.5 !mb-1 !w-10 !h-1.5 !bg-surface-3" />
          <div className="flex items-start justify-between gap-3 px-4 pt-2 pb-2">
            <div className="min-w-0">
              <Drawer.Title className="text-[18px] font-semibold">{title}</Drawer.Title>
              {description ? (
                <Drawer.Description className="text-text-2 text-[14.5px] mt-0.5">{description}</Drawer.Description>
              ) : (
                <Drawer.Description className="sr-only">{title}</Drawer.Description>
              )}
            </div>
            <Drawer.Close asChild>
              <IconButton label="Fechar" size="sm">
                <X className="size-4" aria-hidden />
              </IconButton>
            </Drawer.Close>
          </div>
          <div className="px-4 pb-4 overflow-y-auto overscroll-contain">{children}</div>
          {footer && (
            <div className="flex flex-wrap justify-end gap-2 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-line-soft [&>*]:flex-1 sm:[&>*]:flex-none">
              {footer}
            </div>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

// -------------------------------------------------------------- confirmar
interface ConfirmProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  loading?: boolean;
  children?: ReactNode;
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel, onConfirm, loading, children }: ConfirmProps) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="overlay-fade fixed inset-0 z-[60] bg-[var(--overlay)]" />
        <AlertDialog.Content className="dialog-pop fixed left-1/2 top-1/2 z-[60] w-[calc(100vw-32px)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-panel bg-surface border border-line shadow-float p-5 focus:outline-none">
          <AlertDialog.Title className="text-[18px] font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="text-text-2 mt-2 text-[15px]">{description}</div>
          </AlertDialog.Description>
          {children}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button variant="ghost">Cancelar</Button>
            </AlertDialog.Cancel>
            <Button
              variant="danger"
              loading={loading}
              onClick={(e) => {
                e.preventDefault();
                onConfirm();
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

// ------------------------------------------------------------------ toasts
interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: "info" | "error";
}

const ToastContext = createContext<(t: Omit<ToastItem, "id" | "tone"> & { tone?: ToastItem["tone"] }) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

let nextToast = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const show = useCallback((t: Omit<ToastItem, "id" | "tone"> & { tone?: ToastItem["tone"] }) => {
    setItems((current) => [...current.slice(-2), { id: nextToast++, tone: "info", ...t }]);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      <Toast.Provider swipeDirection="down" duration={4500}>
        {children}
        {items.map((item) => (
          <Toast.Root
            key={item.id}
            type={item.tone === "error" ? "foreground" : "background"}
            onOpenChange={(open) => !open && setItems((current) => current.filter((i) => i.id !== item.id))}
            className={clsx(
              "toast-motion rounded-panel border bg-surface shadow-float px-4 py-3",
              item.tone === "error" ? "border-danger/50" : "border-line",
            )}
          >
            <Toast.Title className={clsx("font-semibold text-[15px]", item.tone === "error" && "text-danger")}>{item.title}</Toast.Title>
            {item.description && <Toast.Description className="text-text-2 text-[14px] mt-0.5">{item.description}</Toast.Description>}
          </Toast.Root>
        ))}
        <Toast.Viewport className="fixed z-[70] flex flex-col gap-2 w-[calc(100vw-32px)] max-w-sm left-1/2 -translate-x-1/2 bottom-[calc(84px+env(safe-area-inset-bottom))] lg:left-auto lg:translate-x-0 lg:right-6 lg:bottom-6 outline-none" />
      </Toast.Provider>
    </ToastContext.Provider>
  );
}
