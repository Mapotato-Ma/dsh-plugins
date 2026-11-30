/**
 * Host half of the composer input-history bundle.
 *
 * Everything is browser-only: the client half observes the composer's submit
 * phase to learn what was sent, keeps the last 20 texts per Session in this
 * browser, and recalls them through the public `inputActions.setDraft` face
 * when the user presses Alt+Up (Alt+Down steps back). This half registers
 * nothing.
 */
export function apply() {}
