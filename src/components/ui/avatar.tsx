import * as React from "react"
import * as AvatarPrimitive from "@radix-ui/react-avatar"

import { cn } from "@/lib/utils"
import { useImageCache } from '@/hooks/useImageCache'
import { loadedAvatarSrcs, isRenderableSrc } from '@/lib/avatarLoaded'

const Avatar = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Root>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Root
    ref={ref}
    className={cn(
      "relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full",
      className
    )}
    {...props}
  />
))
Avatar.displayName = AvatarPrimitive.Root.displayName

const AvatarImage = React.forwardRef<
  HTMLImageElement,
  React.ImgHTMLAttributes<HTMLImageElement>
>(({ className, src, onLoad, onError, alt, ...props }, ref) => {
  // Plain cached <img> layered over the fallback: Radix's image hides itself
  // until reloaded on every mount, which made avatars blink on tab switches.
  const { cachedUrl } = useImageCache(src)
  const candidate = (cachedUrl || src || '').trim()
  const finalSrc = isRenderableSrc(candidate) ? candidate : ''
  const [errored, setErrored] = React.useState(false)
  React.useEffect(() => { setErrored(false) }, [finalSrc])
  if (!finalSrc || errored) return null
  return <img
    ref={ref}
    alt={alt || ''}
    decoding="sync"
    loading="eager"
    draggable={false}
    {...props}
    src={finalSrc}
    onLoad={(e) => { loadedAvatarSrcs.add(finalSrc); onLoad?.(e) }}
    onError={(e) => { setErrored(true); onError?.(e) }}
    className={cn("absolute inset-0 z-10 aspect-square h-full w-full object-cover", className)}
  />
})
AvatarImage.displayName = "AvatarImage"

const AvatarFallback = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Fallback>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Fallback>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Fallback
    ref={ref}
    className={cn(
      "flex h-full w-full items-center justify-center rounded-full bg-muted",
      className
    )}
    {...props}
  />
))
AvatarFallback.displayName = AvatarPrimitive.Fallback.displayName

export { Avatar, AvatarImage, AvatarFallback }
