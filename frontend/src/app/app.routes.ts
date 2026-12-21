import { Routes } from '@angular/router';

const cataloguePage = () => import('./features/catalogue/presentation/catalogue-page/catalogue-page.component').then((module) => module.CataloguePageComponent);

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./features/catalogue/presentation/storefront-layout/storefront-layout.component').then((module) => module.StorefrontLayoutComponent),
    children: [
      { path: '', pathMatch: 'full', loadComponent: cataloguePage, data: { section: 'home' }, title: 'Woodview Butchery' },
      { path: 'fresh-meat', loadComponent: cataloguePage, data: { section: 'fresh-meat' }, title: 'Fresh Meat | Woodview Butchery' },
      { path: 'cooked-meals', loadComponent: cataloguePage, data: { section: 'cooked-meals' }, title: 'Cooked Meals | Woodview Butchery' },
      { path: 'braai-packs', loadComponent: cataloguePage, data: { section: 'braai-packs' }, title: 'Braai Packs | Woodview Butchery' },
      { path: 'specials', loadComponent: cataloguePage, data: { section: 'specials' }, title: 'Specials | Woodview Butchery' },
      { path: 'product/:slug', loadComponent: () => import('./features/catalogue/presentation/product-page/product-page.component').then((module) => module.ProductPageComponent) },
      { path: 'basket', loadComponent: () => import('./features/basket/presentation/basket-page/basket-page.component').then((module) => module.BasketPageComponent), title: 'Basket | Woodview Butchery' },
      { path: 'checkout', loadComponent: () => import('./features/orders/presentation/checkout-page/checkout-page.component').then((module) => module.CheckoutPageComponent), title: 'Checkout | Woodview Butchery' },
      { path: 'track/:token', loadComponent: () => import('./features/orders/presentation/order-tracking/order-tracking.component').then((module) => module.OrderTrackingComponent), title: 'Order Tracking | Woodview Butchery' },
      { path: 'contact', loadComponent: () => import('./features/catalogue/presentation/contact-page/contact-page.component').then((module) => module.ContactPageComponent), title: 'Contact | Woodview Butchery' },
    ],
  },
  { path: '**', redirectTo: '' },
];
