import { User } from "lucide-react";
import type { UserProfile } from "@/types/music";

export function HomeActions({ user, onAccount, inline }: {
  user: UserProfile | null;
  onAccount: () => void;
  inline?: boolean;
}) {
  return (
    <div
      data-stop-stage-click
      className={
        inline
          ? "account-action pointer-events-auto"
          : "account-action fixed right-6 top-6 z-20 md:right-12 md:top-9"
      }
    >
      <button
        type="button"
        onClick={onAccount}
        aria-label={user ? user.username : "登录 / 用户中心"}
        title={user ? user.username : "登录 / 注册"}
        className="relative rounded-full p-2.5 text-white/75 transition duration-200 hover:scale-110 hover:text-white hover:drop-shadow-[0_0_12px_rgba(255,255,255,0.45)]"
      >
        <User className="h-5 w-5" strokeWidth={1.8} />
      </button>
    </div>
  );
}
