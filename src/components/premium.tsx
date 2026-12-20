import { Crown, Gem, Heart, Lock, Sparkles, User } from "lucide-react";
import type { ReactNode } from "react";
import { PAYMENTS_ENABLED, ROLE_INFO, type Role } from "../lib/cloud";
import { useApp } from "../store";
import { Button, Card, cx } from "./ui";

const ROLE_ICON: Record<Role, ReactNode> = {
  free: <User size={11} strokeWidth={2.5} />,
  premium: <Gem size={11} strokeWidth={2.5} />,
  friends: <Heart size={11} strokeWidth={2.5} />,
  founder: <Crown size={11} strokeWidth={2.5} />,
};

export function RoleBadge({ role, size = "sm" }: { role: Role; size?: "sm" | "md" }) {
  const info = ROLE_INFO[role];
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full font-semibold tracking-wide uppercase ring-1 ring-inset",
        size === "sm" ? "px-1.5 py-[1px] text-[9.5px]" : "px-2.5 py-1 text-[11px]",
        info.className,
      )}
    >
      {ROLE_ICON[role]}
      {info.label}
    </span>
  );
}

/** Mostra il contenuto solo con Premium; altrimenti una scheda che invita all'upgrade. */
export function PremiumGate({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const { isPremium, cloudLoading, go } = useApp();
  if (isPremium) return <>{children}</>;
  if (cloudLoading) return null;
  return (
    <Card className="anim-fade-up relative overflow-hidden p-10 text-center">
      <div className="pointer-events-none absolute -top-24 left-1/2 size-80 -translate-x-1/2 rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,#8b5cf6_22%,transparent),transparent_70%)]" />
      <div className="relative mx-auto flex max-w-md flex-col items-center">
        <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-[0_10px_30px_-10px_#7c3aed]">
          <Lock size={20} />
        </div>
        <div className="text-xl font-semibold tracking-tight">{title}</div>
        <p className="mt-2 text-sm text-muted">{text}</p>
        <Button variant="primary" className="mt-6" icon={<Sparkles size={16} />} onClick={() => go("premium")}>
          Scopri Focus Premium
        </Button>
      </div>
    </Card>
  );
}

export function PremiumPill() {
  if (!PAYMENTS_ENABLED) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-gradient-to-r from-violet-500/15 to-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-violet-600 uppercase dark:text-violet-300">
      <Gem size={10} /> Premium
    </span>
  );
}
