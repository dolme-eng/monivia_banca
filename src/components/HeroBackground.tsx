import Image from 'next/image';

export default function HeroBackground() {
  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
      <Image
        src="/assets/hero_architecture.webp"
        alt=""
        fill
        priority
        className="hero-image object-cover object-center opacity-55"
        sizes="100vw"
      />
      <div className="absolute inset-0 bg-primary-deep/45" />
      <div className="absolute inset-0 bg-linear-to-r from-primary-deep/95 via-primary/65 to-primary/10" />
      <div className="absolute inset-0 bg-linear-to-t from-primary-deep via-transparent to-primary-deep/35" />
      <div className="aurora aurora-cyan -left-24 top-1/4 h-[480px] w-[480px] opacity-60" />
      <div className="aurora aurora-indigo bottom-0 right-1/4 h-[420px] w-[420px] opacity-45" />
    </div>
  );
}
