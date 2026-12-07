"use client";

import { useEffect, useRef } from "react";
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

function join(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export interface PixelPanelProps extends HTMLAttributes<HTMLElement> {
  hudTitle?: string;
  hudMeta?: string;
}

export function PixelPanel({ hudTitle, hudMeta, className, children, ...props }: PixelPanelProps) {
  return <section className={join("game-panel", className)} {...props}>
    {hudTitle && <div className="pixel-panel-title"><span>{hudTitle}</span><span>{hudMeta}</span></div>}
    {children}
  </section>;
}

export interface PixelButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  selected?: boolean;
}

export function PixelButton({ variant = "ghost", selected = false, className, type = "button", children, ...props }: PixelButtonProps) {
  return <button type={type} className={join(`btn-${variant}`, selected && "selected", className)} aria-pressed={props["aria-pressed"] ?? (selected || undefined)} {...props}>{children}</button>;
}

export interface PixelChoiceTileProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
}

export function PixelChoiceTile({ selected = false, className, type = "button", children, ...props }: PixelChoiceTileProps) {
  return <button type={type} className={join("option-card", selected && "selected", className)} aria-pressed={props["aria-pressed"] ?? selected} {...props}>{children}</button>;
}

export interface PixelDialogProps {
  labelledBy: string;
  hudTitle: string;
  hudMeta: string;
  className?: string;
  backdropClassName?: string;
  actionsClassName?: string;
  children: ReactNode;
  actions?: ReactNode;
  onClose?: () => void;
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function PixelDialog({ labelledBy, hudTitle, hudMeta, className, backdropClassName, actionsClassName, children, actions, onClose }: PixelDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (!dialog || dialog.contains(document.activeElement)) return;
      (dialog.querySelector<HTMLElement>(FOCUSABLE) ?? dialog).focus();
    });
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && onCloseRef.current) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      const focusable = dialog ? [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)] : [];
      if (!dialog || focusable.length === 0) {
        event.preventDefault();
        dialog?.focus();
        return;
      }
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  return <div className={join("modal-backdrop", backdropClassName)} role="dialog" aria-modal="true" aria-labelledby={labelledBy} ref={dialogRef} tabIndex={-1}>
    <div className={join("game-panel pixel-dialog w-full overflow-hidden", className)}>
      <div className="pixel-dialog-title"><span>{hudTitle}</span><span>{hudMeta}</span></div>
      {children}
      {actions && <div className={join("pixel-dialog-actions", actionsClassName)}>{actions}</div>}
    </div>
  </div>;
}
