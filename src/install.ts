/** Offers installation where the browser allows it, and says how on iPhones, which never ask. */
interface InstallPrompt extends Event { prompt(): Promise<unknown> }

export function offerInstall(button: HTMLButtonElement, help: HTMLElement): void {
  const framed = window.self !== window.top;
  if (framed || matchMedia('(display-mode: standalone)').matches) return;
  if (/iPhone|iPad/.test(navigator.userAgent) && !('standalone' in navigator && navigator.standalone)) {
    help.textContent = 'To install: tap Share, then Add to Home Screen.';
    help.hidden = false;
  }
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    button.hidden = false;
    button.onclick = () => {
      button.hidden = true; // a prompt can be used only once
      void (e as InstallPrompt).prompt();
    };
  });
  addEventListener('appinstalled', () => { button.hidden = true; });
}
