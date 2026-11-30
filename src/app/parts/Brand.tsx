export function Brand({ dark }: { dark?: boolean }) {
  return <span className={`lt-brand${dark ? ' dark' : ''}`}>Lanka Threads<small>Shop system</small></span>;
}
