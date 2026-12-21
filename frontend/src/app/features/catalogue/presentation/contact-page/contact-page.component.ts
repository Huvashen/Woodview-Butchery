import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CatalogueStore } from '../../application/catalogue.store';

@Component({
  selector: 'wb-contact-page',
  templateUrl: './contact-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContactPageComponent {
  protected readonly store = inject(CatalogueStore);
  protected readonly days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
}
