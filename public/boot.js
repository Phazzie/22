// This small blocking script runs before the application bundle or manifest.
(() => {
  if (location.hash) {
    const params = new URLSearchParams(location.hash.slice(1))
    history.replaceState(null, '', location.pathname + location.search)
    window.studioInvite = params.get('invite') || ''
  }
  // Chrome can offer installation while the user is still entering a code.
  addEventListener('beforeinstallprompt', event => {
    if (typeof event.prompt !== 'function') return
    event.preventDefault()
    window.studioOffer = event
    dispatchEvent(new Event('studio-install'))
  })
  addEventListener('appinstalled', () => {
    delete window.studioOffer
    window.studioInstalled = true
  })
})()
