import type { Product } from '@/data/products';

export function ProductImage({ p, className = '', big = false }: { p: Product; className?: string; big?: boolean }) {
  if (p.image) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={p.image} alt="" className={`h-full w-full object-cover ${className}`} loading="lazy" />;
  }
  return (
    <div className={`grid h-full w-full place-items-center ${className}`} style={{ background: p.color || '#f5f5f4' }} aria-hidden>
      <span className={big ? 'text-7xl' : 'text-5xl'}>{p.emoji || '📦'}</span>
    </div>
  );
}
