import { User } from "lucide-react";
import type { UserProfile } from "@/types/music";

export function HomeActions({ user, onAccount, visible }: {
  user: UserProfile | null;
  onAccount: () => void;
  visible: boolean;
}) {
  return (
    <div
      data-stop-stage-click
      inert={!visible}
      className={`account-action player-top-ui fixed right-12 top-9 z-20 ${visible ? "" : "is-ui-hidden"}`}
    >
      <button
        type="button"
        onClick={onAccount}
        aria-label={user ? user.username : "登录 / 用户中心"}
        title={user ? user.username : "登录 / 注册"}
        className="relative rounded-full p-2.5 text-content/75 transition duration-200 hover:scale-110 hover:text-content hover:drop-shadow-[0_0_12px_rgba(255,255,255,0.45)]"
      >
        <User className="h-5 w-5" strokeWidth={1.8} />
      </button>
    </div>
  );
}
