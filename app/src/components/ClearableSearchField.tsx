import { useRef } from "react";
import { Icon } from "./Icon";
import { SearchClearButton } from "./SearchClearButton";

export function ClearableSearchField({
  className,
  label,
  placeholder = label,
  value,
  onChange,
  focusOnOpen = false,
  iconSize = 14,
}: {
  className: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  focusOnOpen?: boolean;
  iconSize?: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={`clearable-search ${className}`}>
      <Icon name="search" size={iconSize} />
      <input
        ref={input}
        role="searchbox"
        data-autofocus={focusOnOpen ? "" : undefined}
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.key !== "Escape" || !value)
            return;
          event.preventDefault();
          event.stopPropagation();
          onChange("");
        }}
      />
      {value && (
        <SearchClearButton
          onClear={() => {
            onChange("");
            input.current?.focus();
          }}
        />
      )}
    </div>
  );
}
