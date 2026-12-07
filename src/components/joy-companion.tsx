"use client";
/* eslint-disable @next/next/no-img-element */

import { useState, type ReactNode } from "react";
import { useApp } from "./app-provider";
import { joyCopy, normalizeJoyState, OFFICIAL_JOY } from "@/src/lib/official-joy";
import type { JoySize, JoyState, JoyVariant } from "@/src/lib/types";

export interface JoyAvatarProps {
  state: JoyState;
  variant: JoyVariant;
  size?: JoySize;
  ariaLabel?: string;
  decorative?: boolean;
}

export interface JoyContextBlockProps {
  state: JoyState;
  variant: JoyVariant;
  title?: string;
  description?: string;
  statusText?: string;
  actions?: ReactNode;
  size?: JoySize;
  className?: string;
}

const SIZE_CLASS: Record<JoySize, string> = {
  xs: "joy-xs",
  sm: "joy-sm",
  md: "joy-md",
  lg: "joy-lg",
};

const ASSET: Record<JoyState, string> = {
  idle: "/joy/joy-idle.png",
  input: "/joy/joy-input.png",
  parse: "/joy/joy-parse.png",
  search: "/joy/joy-search.png",
  result: "/joy/joy-result.png",
  conflict: "/joy/joy-conflict.png",
  confirm: "/joy/joy-confirm.png",
  error: "/joy/joy-error.png",
};

function JoyAsset({ state, eager }: { state: JoyState; eager: boolean }) {
  const [useFallback, setUseFallback] = useState(false);
  const [assetUnavailable, setAssetUnavailable] = useState(false);

  if (assetUnavailable) return <span className="joy-fallback" aria-hidden="true">J</span>;

  return <img
    src={useFallback ? ASSET.idle : ASSET[state]}
    alt=""
    width={256}
    height={256}
    draggable={false}
    loading={eager ? "eager" : "lazy"}
    onError={() => {
      if (!useFallback && state !== "idle") setUseFallback(true);
      else setAssetUnavailable(true);
    }}
  />;
}

export function JoyAvatar({ state, variant, size = "md", ariaLabel, decorative = false }: JoyAvatarProps) {
  const safeState = normalizeJoyState(state);
  return <div
    className={`joy-avatar joy-pixel ${SIZE_CLASS[size]} joy-variant-${variant} joy-state-${safeState}`}
    role={decorative ? undefined : "img"}
    aria-hidden={decorative ? true : undefined}
    aria-label={decorative ? undefined : ariaLabel ?? `官方像素乔伊，当前状态：${safeState}`}
    data-joy-name={OFFICIAL_JOY.name}
    data-joy-color="coral"
    data-joy-style="official-pixel"
    data-joy-state={safeState}
    data-joy-variant={variant}
  >
    <JoyAsset key={safeState} state={safeState} eager={variant === "conclusion"}/>
  </div>;
}

export function JoyContextBlock({ state, variant, title, description, statusText, actions, size, className = "" }: JoyContextBlockProps) {
  const app = useApp();
  const copy = title ?? joyCopy(state, app.state.settings.joyDensity);
  const meaningful = variant !== "inline" || Boolean(copy || description || statusText);
  return <section className={`joy-context joy-context-${variant} ${app.state.settings.joyMotionEnabled ? "" : "joy-motion-off"} ${className}`.trim()} data-testid={`joy-context-${state}`}>
    <JoyAvatar state={state} variant={variant} size={size ?? (variant === "conclusion" ? "lg" : variant === "inline" ? "sm" : "md")} decorative={!meaningful} ariaLabel={meaningful ? `乔伊：${copy || statusText || state}` : undefined}/>
    {(copy || description || statusText || actions) && <div className="joy-context-copy">
      {copy && <h2>{copy}</h2>}
      {description && <p>{description}</p>}
      {statusText && <small>{statusText}</small>}
      {actions && <div className="joy-context-actions">{actions}</div>}
    </div>}
  </section>;
}
