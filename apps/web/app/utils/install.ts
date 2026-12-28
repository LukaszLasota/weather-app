/** What Chromium hands over once it could install the site; Safari and Firefox never do. */
export interface InstallOffer extends Event {
  prompt: () => Promise<unknown>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

declare global {
  interface Window {
    /** The newest offer, taken by INSTALL_SCRIPT. */
    installOffer?: InstallOffer
  }
  interface Navigator {
    /** Only in Safari and its kin: whether the page runs as an app (from the Home Screen, the Dock). */
    readonly standalone?: boolean
  }
}

/**
 * Runs in <head>: the offer to install can come before the app has started,
 * and comes once. Taken, it no longer makes Chrome on a phone show a bar of
 * its own over the page: the footer has a button instead.
 */
export const INSTALL_SCRIPT = `addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.installOffer=e})`
