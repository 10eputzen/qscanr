import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app';
import { UpdateService } from './app/services/update.service';

bootstrapApplication(AppComponent, appConfig)
  .then((appRef) => {
    const updateService = appRef.injector.get(UpdateService);
    updateService.init();
  })
  .catch((err) => console.error(err));
