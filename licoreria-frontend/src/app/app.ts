import { Component, HostListener, inject, OnInit, signal } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { CommonModule } from '@angular/common';
import { filter, take } from 'rxjs';

const LAST_BACKGROUND_AT_KEY = 'basestock.last-background-at';
const RETURN_HOME_AFTER_MS = 24 * 60 * 60 * 1000;

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, CommonModule],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit {
  protected readonly title = signal('licoreria-frontend');
  hasUnsavedChanges = false;
  private readonly router = inject(Router);

  ngOnInit(): void {
    this.returnHomeIfAwayTooLong();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.visibilityState === 'hidden') {
      localStorage.setItem(LAST_BACKGROUND_AT_KEY, String(Date.now()));
      return;
    }

    this.returnHomeIfAwayTooLong();
  }

  private returnHomeIfAwayTooLong(): void {
    const lastBackgroundAt = Number(localStorage.getItem(LAST_BACKGROUND_AT_KEY));
    if (!lastBackgroundAt) {
      return;
    }

    localStorage.removeItem(LAST_BACKGROUND_AT_KEY);
    if (Date.now() - lastBackgroundAt < RETURN_HOME_AFTER_MS) {
      return;
    }

    const navigateHome = () => {
      const currentPath = this.router.url.split(/[?#]/)[0];
      if (currentPath !== '/' && currentPath !== '/home') {
        void this.router.navigateByUrl('/home', { replaceUrl: true });
      }
    };

    if (this.router.navigated) {
      navigateHome();
      return;
    }

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        take(1)
      )
      .subscribe(navigateHome);
  }
}