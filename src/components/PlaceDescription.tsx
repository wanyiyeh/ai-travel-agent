/**
 * The line under a lodging's name: the packaged description of an
 * OpenStreetMap place (ADR-0026, ADR-0027), when it has one. Stops and meals
 * render their own description.
 */
export function ShownDescription({
  item,
  className,
}: {
  item: { description?: string | null };
  className?: string;
}) {
  return item.description ? (
    <p className={className}>{item.description}</p>
  ) : null;
}
