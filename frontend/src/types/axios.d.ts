import 'axios'

declare module 'axios' {
  interface AxiosRequestConfig<D = any, P = any> {
    feedback?: boolean
    feedbackAnchor?: unknown
  }
}
