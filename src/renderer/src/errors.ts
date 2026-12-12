// Electron puts its own prefix before the message from the main process.
export const errorText = (error: unknown): string =>
  String(error).replace(/^(.*?Error invoking remote method '[^']*': )?(Error: )?/, '')
