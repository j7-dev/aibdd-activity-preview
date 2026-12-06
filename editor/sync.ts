/** The only code that talks to Orca. The preview is read-only: it never sends an edit, so the
 *  file's text is always what Orca (or an agent writing the file) last gave it. */
export function start() {
  const document = orca.document
  if (!document) {
    throw new Error('this file runs as a custom editor')
  }
  return document.session<string>()
}
