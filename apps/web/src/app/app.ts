import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppNav } from './shared/ui/app-nav';
import { DemoBanner } from './shared/ui/demo-banner';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, DemoBanner, AppNav],
  template: '<app-demo-banner /><app-nav /><router-outlet />',
})
export class App {}
