import { useEffect } from "react"
import { X } from "lucide-react"
import { useToast, removeToast } from "@/hooks/use-toast"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"

/** Parent login confirmation sits above the parent content, where it cannot cover content. */
export function ParentLoginNotice() {
  const { toasts } = useToast()
  const notice = toasts.find((t) => t.inlineParent && t.open)
  const id = notice?.id

  useEffect(() => {
    if (id === undefined) return
    const timer = window.setTimeout(() => removeToast(id), 3000)
    return () => {
      window.clearTimeout(timer)
      removeToast(id)
    }
  }, [id])

  if (!notice) return null
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-white px-4 py-1" role="status" data-testid="parent-login-notice">
      <p className="text-xs leading-tight text-foreground sm:text-sm">
        <span className="font-semibold">{notice.title}</span>{" "}
        <span>{notice.description}</span>
      </p>
      <button
        type="button"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Dismiss notification"
        onClick={() => removeToast(notice.id)}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  )
}

export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider>
      {toasts.filter((t) => !t.inlineParent).map(function ({ id, title, description, action, inlineParent, ...props }) {
        return (
          <Toast key={id} {...props}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose />
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
