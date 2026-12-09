import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, Injectable, provideBrowserGlobalErrorListeners } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy, provideRouter, withComponentInputBinding, withHashLocation, withInMemoryScrolling } from '@angular/router';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { authInterceptor, mockApiInterceptor } from './core/auth/interceptors';
import { APP_NAME } from './core/config';

@Injectable()
class AppTitleStrategy extends TitleStrategy {
  constructor(private readonly title: Title) {
    super();
  }
  override updateTitle(snapshot: RouterStateSnapshot): void {
    const t = this.buildTitle(snapshot);
    this.title.setTitle(t ? `${t} · ${APP_NAME}` : APP_NAME);
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'top' }),
      ...(environment.hashRouting ? [withHashLocation()] : []),
    ),
    // Order matters: the auth interceptor adds the token, then the mock answers (in mock mode).
    provideHttpClient(withInterceptors([authInterceptor, mockApiInterceptor])),
    { provide: TitleStrategy, useClass: AppTitleStrategy },
  ],
};
