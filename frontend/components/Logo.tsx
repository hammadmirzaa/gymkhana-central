/* The official logo is a transparent PNG (no white box), but its wordmark is black - so it is always placed on a light surface. */
// eslint-disable-next-line @next/next/no-img-element
export const Logo = ({ className = 'h-16' }: { className?: string }) => <img src="/brand/logo.png" alt="Gujranwala Gymkhana" className={`w-auto ${className}`} />;
