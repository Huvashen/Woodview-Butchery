import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { StoreSettings, TradingHours } from '../../settings/domain/store-settings.model';
import { ADMIN_SETTINGS_REPOSITORY } from '../domain/admin-settings.repository';

@Component({
  selector: 'wb-admin-settings',
  imports: [FormsModule],
  templateUrl: './settings-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPageComponent implements OnInit {
  private readonly repository = inject(ADMIN_SETTINGS_REPOSITORY);
  protected readonly settings = signal<StoreSettings | null>(null);
  protected readonly busy = signal(false);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly success = signal('');
  protected readonly unavailableDate = signal('');
  protected readonly days = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  protected readonly notificationTypes = [
    'new',
    'confirmed',
    'ready',
    'cancelled',
    'declined',
    'edited',
  ] as const;
  ngOnInit(): void {
    void this.load();
  }
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const settings = await this.repository.getSettings();
      this.settings.set({
        ...settings,
        trading_hours: this.fillDays(settings.trading_hours),
        collection_hours: settings.collection_hours
          ? this.fillDays(settings.collection_hours)
          : null,
      });
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Unable to load settings.');
    } finally {
      this.loading.set(false);
    }
  }
  private fillDays(hours: TradingHours[]): TradingHours[] {
    return this.days.map(
      (_, day) =>
        hours.find((value) => value.day === day) ?? {
          day,
          opens: '08:00',
          closes: '17:00',
          enabled: false,
        },
    );
  }
  protected patch(changes: Partial<StoreSettings>): void {
    this.settings.update((current) => (current ? { ...current, ...changes } : current));
    this.success.set('');
  }
  protected setFee(value: number | null): void {
    this.patch({ cooking_fee_cents: Math.round((value ?? 0) * 100) });
  }
  protected updateHours(
    kind: 'trading_hours' | 'collection_hours',
    day: number,
    changes: Partial<TradingHours>,
  ): void {
    const settings = this.settings();
    if (!settings) return;
    const hours = settings[kind] ?? settings.trading_hours;
    this.patch({
      [kind]: hours.map((entry) => (entry.day === day ? { ...entry, ...changes } : entry)),
    });
  }
  protected separateCollection(checked: boolean): void {
    this.patch({
      collection_hours: checked
        ? this.settings()?.trading_hours.map((entry) => ({ ...entry }))
        : null,
    });
  }
  protected addUnavailableDate(): void {
    const settings = this.settings();
    const date = this.unavailableDate();
    if (settings && date && !settings.unavailable_dates.includes(date)) {
      this.patch({ unavailable_dates: [...settings.unavailable_dates, date].sort() });
      this.unavailableDate.set('');
    }
  }
  protected removeUnavailableDate(date: string): void {
    this.patch({
      unavailable_dates: this.settings()?.unavailable_dates.filter((value) => value !== date) ?? [],
    });
  }
  protected updateNotification(
    key: (typeof this.notificationTypes)[number],
    checked: boolean,
  ): void {
    const settings = this.settings();
    if (settings)
      this.patch({
        customer_notifications: { ...settings.customer_notifications, [key]: checked },
      });
  }
  protected async save(): Promise<void> {
    const settings = this.settings();
    if (!settings || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.success.set('');
    try {
      this.settings.set(
        await this.repository.saveSettings({
          ...settings,
          whatsapp: settings.whatsapp.trim(),
          name: settings.name.trim(),
          logo_url: settings.logo_url?.trim() || null,
        }),
      );
      this.success.set('Store settings saved.');
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Settings could not be saved.');
    } finally {
      this.busy.set(false);
    }
  }
}
