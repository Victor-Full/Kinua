import type { Access } from "@/engines/api/types";
import { accessLabel } from "@/engines/domain/access";

export default function AccessBadge({
  access,
  trial,
  unlimited,
}: {
  access: Access;
  trial?: boolean;
  unlimited?: boolean;
}) {
  return (
    <span className={"access-badge " + (!access.allowed ? "blocked" : "")}>
      {accessLabel(access, { trial, unlimited })}
    </span>
  );
}
