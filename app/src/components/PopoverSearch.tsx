import type { ComponentPropsWithRef } from "react";
import { Icon } from "./Icon";

export function PopoverSearch(props: ComponentPropsWithRef<"input">) {
  return (
    <div className="menu-search">
      <Icon name="search" size={13} />
      <input autoComplete="off" spellCheck={false} {...props} />
    </div>
  );
}
