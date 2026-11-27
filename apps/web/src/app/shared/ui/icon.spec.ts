import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Icon } from './icon';

@Component({ imports: [Icon], template: '<app-icon name="mic" [size]="18" />' })
class Host {}

describe('Icon', () => {
  it('renders a hidden svg of the given size', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const host = fixture.nativeElement.querySelector('app-icon') as HTMLElement;
    expect(host.getAttribute('aria-hidden')).toBe('true');
    const svg = host.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe('18');
    expect(svg?.querySelectorAll('path').length).toBeGreaterThan(0);
  });
});
