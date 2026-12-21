import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DismissibleNotice } from "./learning-sync-indicator";

const ErrorOutlet = createContext<HTMLElement | null>(null);
const SetErrorOutlet = createContext<((element: HTMLDivElement | null) => void) | undefined>(undefined);

export function PanelErrors({ children }: { children: ReactNode }) {
  const [outlet, setOutlet] = useState<HTMLDivElement | null>(null);
  return <SetErrorOutlet.Provider value={setOutlet}>
    <ErrorOutlet.Provider value={outlet}>{children}</ErrorOutlet.Provider>
  </SetErrorOutlet.Provider>;
}

export function PanelErrorOutlet() {
  const setOutlet = useContext(SetErrorOutlet);
  return <div className="panel-error-outlet" ref={setOutlet} />;
}

interface PanelErrorProps {
  message: string;
  children?: ReactNode;
  onDismiss?: () => void;
}

export function PanelError(props: PanelErrorProps) {
  return <ErrorNotice key={props.message} {...props} />;
}

function ErrorNotice({ message, children, onDismiss }: PanelErrorProps) {
  const outlet = useContext(ErrorOutlet);
  const [dismissed, setDismissed] = useState(false);
  if (dismissed || !outlet) return null;
  const notice = <DismissibleNotice error onDismiss={onDismiss ?? (() => setDismissed(true))}>
    <span dir="auto">{message}</span>
    {children}
  </DismissibleNotice>;
  return createPortal(notice, outlet);
}
