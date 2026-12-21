import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { CatalogueStore } from '../../application/catalogue.store';
import { BasketStore } from '../../../basket/application/basket.store';

@Component({
  selector: 'wb-storefront-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './storefront-layout.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StorefrontLayoutComponent implements OnInit {
  protected readonly store = inject(CatalogueStore);
  protected readonly basket = inject(BasketStore);
  protected readonly navigation = [
    { path: '/', text: 'Home' },
    { path: '/fresh-meat', text: 'Fresh meat' },
    { path: '/cooked-meals', text: 'Cooked meals' },
    { path: '/braai-packs', text: 'Braai packs' },
    { path: '/specials', text: 'Specials' },
    { path: '/contact', text: 'Contact' },
  ];

  ngOnInit(): void {
    void this.store.load();
  }
}
