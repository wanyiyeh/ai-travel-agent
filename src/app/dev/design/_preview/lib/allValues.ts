/**
 * Lists every member of a string union, checked by the compiler: leaving one
 * out is a type error. Component docs use it for variant and size lists, so
 * adding a variant to a component fails `tsc` until /dev/design shows it.
 *
 *   const SIZES = allValues<NonNullable<ButtonProps["size"]>>()(["sm", "md"]);
 */
export function allValues<T extends string>() {
  return <const A extends readonly T[]>(
    values: A & ([T] extends [A[number]] ? unknown : { missing: Exclude<T, A[number]> }),
  ): A => values;
}
