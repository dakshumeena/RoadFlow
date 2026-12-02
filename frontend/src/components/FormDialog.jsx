import { useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";

export default function FormDialog({ title, subtitle, close, busy, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    const overflow = document.body.style.overflow;
    const opener = document.activeElement;
    dialog.showModal();
    dialog.querySelector('input:not(:disabled)')?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog ref={ref} aria-labelledby="form-dialog-title"
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(36rem,calc(100%-2rem))] max-w-none overflow-auto rounded-2xl bg-white text-stone-800 shadow-xl backdrop:bg-stone-950/35"
      onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}
      onKeyDown={(event) => { if (event.key === "Escape") event.stopPropagation(); }}>
      <header className="flex items-start justify-between gap-4 border-b border-stone-200 px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id="form-dialog-title" className="m-0 text-xl">{title}</h2>
          {subtitle && <p className="mt-1 break-words text-sm text-stone-600">{subtitle}</p>}
        </div>
        <button type="button" aria-label="Close dialog" disabled={busy} onClick={close} className="grid size-9 shrink-0 place-items-center rounded-md text-stone-500 hover:bg-stone-100"><X size={18} /></button>
      </header>
      {children}
    </dialog>
  );
}
