import { useRef, type ComponentPropsWithoutRef, type RefObject } from "react";
import { t } from "../lib/i18n";
import { Icon } from "./Icon";

export function ClearableSearch({
  className,
  iconSize = 14,
  clearIcon = "close",
  inputRef,
  type = "search",
  value,
  onChange,
  ...inputProps
}: Omit<ComponentPropsWithoutRef<"input">, "value" | "onChange"> & {
  className: string;
  iconSize?: number;
  clearIcon?: "close" | "eraser";
  inputRef?: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (value: string) => void;
}) {
  const localInput = useRef<HTMLInputElement>(null);
  const input = inputRef ?? localInput;

  return (
    <div className={`clearable-search ${className}`}>
      <Icon name="search" size={iconSize} />
      <input
        {...inputProps}
        ref={input}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value !== "" && (
        <button
          type="button"
          className="icon-button search-clear"
          aria-label={t("Clear search")}
          disabled={inputProps.disabled || inputProps.readOnly}
          onPointerDown={(event) => {
            if (event.button === 0) event.preventDefault();
          }}
          onClick={() => {
            input.current?.focus({ preventScroll: true });
            onChange("");
          }}
        >
          <Icon name={clearIcon} size={14} />
        </button>
      )}
    </div>
  );
}
