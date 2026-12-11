/**
 * The Proset mark (the P with a crosshair in its bowl and the brass square),
 * drawn in theme colours so it suits both light and dark mode. Same shapes as
 * build/icon.svg, with the thicker crosshair from icon-small.svg so it reads
 * at header size. `zeroIn` closes the crosshair in once, as the app opens.
 */
export function ProsetMark({ className, zeroIn = false }: { className?: string; zeroIn?: boolean }) {
  return (
    <svg viewBox="583 474 773 954" className={className} aria-hidden>
      <path
        fill="var(--color-ink)"
        fillRule="evenodd"
        d="M583 502H1180L1348 670V1066L1180 1235H745V1428H583Z M745 663V1073H1115L1187 1001V735L1115 663Z"
      />
      <g fill="var(--color-sight)" className={zeroIn ? 'zero-in' : undefined} style={{ ['--zero-d' as string]: '90px' }}>
        <rect x="936" y="718" width="60" height="100" />
        <rect x="936" y="918" width="60" height="100" />
        <rect x="816" y="838" width="100" height="60" />
        <rect x="1016" y="838" width="100" height="60" />
      </g>
      <rect x="1272" y="474" width="84" height="84" fill="var(--color-sand)" />
    </svg>
  )
}
