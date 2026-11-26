import { Component, type OnInit, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HealthService } from './core/api/health.service';
import { da } from './shared/i18n/da';

type HealthState = 'checking' | 'ok' | 'error';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
})
export class App implements OnInit {
  private readonly health = inject(HealthService);

  protected readonly t = da;
  protected readonly healthState = signal<HealthState>('checking');
  protected readonly apiVersion = signal<string | null>(null);

  ngOnInit(): void {
    this.checkHealth();
  }

  protected checkHealth(): void {
    this.healthState.set('checking');
    this.health.check().subscribe({
      next: (res) => {
        this.apiVersion.set(res.version);
        this.healthState.set('ok');
      },
      error: () => this.healthState.set('error'),
    });
  }
}
