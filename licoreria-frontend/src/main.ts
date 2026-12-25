import { bootstrapApplication } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import { filter, take } from 'rxjs';
import { appConfig } from './app/app.config';
import { App } from './app/app';

function hideStartupScreen(): void {
  const splash = document.getElementById('app-splash');
  if (!splash) {
    return;
  }

  splash.setAttribute('aria-hidden', 'true');
  splash.classList.add('is-hidden');

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    splash.remove();
    return;
  }

  window.setTimeout(() => splash.remove(), 240);
}

bootstrapApplication(App, appConfig)
  .then((appRef) => {
    const router = appRef.injector.get(Router);
    const reveal = () => window.requestAnimationFrame(hideStartupScreen);

    if (router.navigated) {
      reveal();
      return;
    }

    router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        take(1)
      )
      .subscribe(reveal);
  })
  .catch((err) => console.error(err));
