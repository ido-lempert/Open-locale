import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LoginComponent } from './login.component';
import { ApiService } from '../api.service';

const api = {
  getOidcInfo: () => Promise.resolve({ configured: false }),
  getSamlSpInfo: () => Promise.resolve({ browserEnabled: false }),
};

async function render() {
  await TestBed.configureTestingModule({
    imports: [LoginComponent],
    providers: [provideRouter([]), { provide: ApiService, useValue: api }],
  }).compileComponents();
  const fixture = TestBed.createComponent(LoginComponent);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('login accessibility', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('groups the mode tabs and exposes the current mode with aria-pressed', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    const group = el.querySelector('.tabs');
    expect(group?.getAttribute('role')).toBe('group');
    expect(group?.getAttribute('aria-label')).toBe('Account mode');
    const [login, signup] = Array.from(el.querySelectorAll<HTMLButtonElement>('.tabs button'));
    expect(login.getAttribute('aria-pressed')).toBe('true');
    expect(signup.getAttribute('aria-pressed')).toBe('false');
    signup.click();
    fixture.detectChanges();
    expect(login.getAttribute('aria-pressed')).toBe('false');
    expect(signup.getAttribute('aria-pressed')).toBe('true');
  });

  it('mode tabs are plain buttons that never submit the form', async () => {
    const el = (await render()).nativeElement as HTMLElement;
    for (const b of Array.from(el.querySelectorAll('.tabs button'))) {
      expect(b.getAttribute('type')).toBe('button');
    }
    const submit = el.querySelectorAll('button[type=submit]');
    expect(submit).toHaveLength(1);
  });

  it('every input is wrapped by a text label and has autocomplete', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    for (const input of Array.from(el.querySelectorAll('input'))) {
      expect(input.closest('label')?.textContent?.trim().length).toBeGreaterThan(0);
      expect(input.getAttribute('autocomplete')).toBeTruthy();
    }
    (el.querySelectorAll('.tabs button')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('input[name=password]')?.getAttribute('autocomplete')).toBe('new-password');
    expect(el.querySelector('input[name=displayName]')?.getAttribute('autocomplete')).toBe('name');
  });
});
