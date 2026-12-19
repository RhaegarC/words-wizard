export interface KeyboardAction {
  label: string
  onClick: () => void
}

export type FeedbackKind = "correct" | "hint" | "reveal"

/**
 * Feature 69: the feedback copy and its next action, shared by the choice
 * modes' feedback panel and the typed-spelling keyboard's action key.
 */
export interface ExerciseFeedback {
  kind: FeedbackKind
  title: string
  detail: string | null
  action: KeyboardAction
}
