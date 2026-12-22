import { Ban, Check } from "lucide-react";
import type { Access } from "@/engines/api/types";
import { accessLabel } from "@/engines/domain/access";
import { classNames } from "@/shared/ui/classNames";

export default function AccessBadge({
  access,
  trial,
  unlimited,
}: {
  access: Access;
  trial?: boolean;
  unlimited?: boolean;
}) {
  const Icon = access.allowed ? Check : Ban;
  return (
    <span className={classNames("access-badge", !access.allowed && "blocked")}>
      <Icon size={12} aria-hidden />
      {accessLabel(access, { trial, unlimited })}
    </span>
  );
}
