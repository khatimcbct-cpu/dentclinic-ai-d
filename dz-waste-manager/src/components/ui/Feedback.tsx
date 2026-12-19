import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { useI18n } from '../../i18n/I18nContext';

type ToastKind = 'success' | 'error' | 'info' | 'warning';
interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
}
interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}

interface FeedbackValue {
  toast: (kind: ToastKind, title: string, message?: string) => void;
  confirm: (o: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackValue | null>(null);

const icons = { success: CheckCircle2, error: XCircle, info: Info, warning: AlertTriangle };
const colors = {
  success: 'text-emerald-600 bg-emerald-50',
  error: 'text-red-600 bg-red-50',
  info: 'text-sky-600 bg-sky-50',
  warning: 'text-amber-600 bg-amber-50',
};

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const { L } = useI18n();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmState, setConfirmState] = useState<(ConfirmOptions & { open: boolean }) | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const seq = useRef(0);

  const toast = useCallback((kind: ToastKind, title: string, message?: string) => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, kind, title, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const confirm = useCallback((o: ConfirmOptions) => {
    setConfirmState({ ...o, open: true });
    return new Promise<boolean>((resolve) => (resolver.current = resolve));
  }, []);

  const close = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setConfirmState(null);
  };

  return (
    <FeedbackContext.Provider value={{ toast, confirm }}>
      {children}
      {confirmState && (
        <Modal
          open
          size="sm"
          onClose={() => close(false)}
          title={confirmState.title}
          footer={
            <>
              <Button variant="outline" onClick={() => close(false)}>
                {L('Annuler', 'إلغاء')}
              </Button>
              <Button variant={confirmState.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
                {confirmState.confirmLabel ?? L('Confirmer', 'تأكيد')}
              </Button>
            </>
          }
        >
          <div className="flex gap-3">
            <span className={`inline-flex size-10 shrink-0 items-center justify-center rounded-full ${confirmState.danger ? 'bg-red-50 text-red-600' : 'bg-forest-50 text-forest-700'}`}>
              <AlertTriangle className="size-5" />
            </span>
            <div className="text-sm text-slate-600">{confirmState.message}</div>
          </div>
        </Modal>
      )}
      {createPortal(
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[1100] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:end-4 sm:items-end">
          {toasts.map((t) => {
            const Icon = icons[t.kind];
            return (
              <div key={t.id} className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-lg animate-slide-up">
                <span className={`inline-flex size-8 shrink-0 items-center justify-center rounded-lg ${colors[t.kind]}`}>
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">{t.title}</p>
                  {t.message && <p className="mt-0.5 text-xs text-slate-500">{t.message}</p>}
                </div>
                <button className="text-slate-400 hover:text-slate-700" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
                  <X className="size-4" />
                </button>
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </FeedbackContext.Provider>
  );
}

export function useFeedback(): FeedbackValue {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('useFeedback must be used inside FeedbackProvider');
  return ctx;
}
