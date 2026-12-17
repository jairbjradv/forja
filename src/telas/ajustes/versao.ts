/** `1.0.0` → `v1.0`. */
export function versaoCurta(v: string): string {
  return `v${v.split('.').slice(0, 2).join('.')}`;
}
