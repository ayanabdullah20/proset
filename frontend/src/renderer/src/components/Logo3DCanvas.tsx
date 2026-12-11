import { useEffect, useRef, useState } from 'react'
import { ProsetMark } from './ProsetMark'

/**
 * The 3D Proset mark (three/logo3d.ts). Until Three.js has loaded, and if
 * WebGL isn't available, the flat mark stands in.
 */
export function Logo3DCanvas({ size = 200 }: { size?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')

  useEffect(() => {
    let logo: import('../three/logo3d').Logo3D | null = null
    let disposed = false
    import('../three/logo3d')
      .then(({ Logo3D }) => {
        if (disposed || !canvas.current) return
        logo = new Logo3D(canvas.current, size)
        setState('ready')
      })
      .catch(() => !disposed && setState('failed'))
    return () => {
      disposed = true
      logo?.dispose()
    }
  }, [size])

  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      {state !== 'ready' && <ProsetMark className="absolute inset-[22%] m-auto h-[56%] w-auto" />}
      {state !== 'failed' && (
        <canvas ref={canvas} width={size} height={size} role="img" aria-label="Proset logo" className="absolute inset-0 size-full" />
      )}
    </div>
  )
}
