import { Icon, type IconName } from "./Icon";

const areaIcons = new Map<string, IconName>([
  ["product", "target"],
  ["design", "palette"],
  ["engineering", "code"],
  ["operations", "gear"],
  ["research", "flask"],
]);

export function AreaMark({
  area,
  size = 14,
}: {
  area: string | null;
  size?: number;
}) {
  const icon =
    area === null
      ? "layerEmpty"
      : (areaIcons.get(area.toLowerCase()) ?? "layers");
  return (
    <span className="area-mark">
      <Icon name={icon} size={size} />
    </span>
  );
}
