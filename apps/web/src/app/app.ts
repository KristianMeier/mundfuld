import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { DemoBanner } from './shared/ui/demo-banner';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, DemoBanner],
  template: '<app-demo-banner /><router-outlet />',
})
export class App {}
